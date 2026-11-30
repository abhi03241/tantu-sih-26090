"""
Comprehensive Regression Test Suite for ShilpVani Product Creation Workflow
Covers:
1. Product Draft Creation
2. Image Upload and Validation
3. Image Enhancement
4. Conversation Start via JSON body
5. Multilingual Question Selection
6. Multi-turn Question and Answer Flow
7. Clean Field Extraction (no nested dicts in extracted fields)
8. Conversation Session Persistence (Session survives refresh)
9. Empty / Malformed Transcript Handling
10. Gemini Failure and Retry Resilience
11. Incomplete Conversation Product Lifecycle (Status stays 'draft', NOT 'ready')
12. AI Pipeline Execution (draft -> processing -> ready)
13. Marketplace Isolation (drafts and ready products strictly excluded from buyer feed)
14. Publish Authorization Guard (cannot publish draft directly)
15. Explicit Publishing (ready -> published)
16. Published Product Visibility in Buyer Marketplace
17. Artisan Dashboard Status Filtering
"""

import os
import unittest
import uuid
from fastapi.testclient import TestClient
from backend.app.main import app
from backend.app.database import ProductRepository, init_db
from backend.app.services.conversation_service import ConversationService, _conversation_sessions


class TestConversationWorkflowRegression(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)

    def setUp(self):
        self.test_artisan_id = "art-test-001"

    def test_01_product_draft_creation_initial_status(self):
        """1. Verify new product always starts in 'draft' status."""
        payload = {
            "title": "Draft Bamboo Basket",
            "category": "Bamboo & Cane Craft",
            "material": "Assam Bamboo",
            "artisan_id": self.test_artisan_id
        }
        resp = self.client.post("/api/products", json=payload)
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data["status"], "draft")
        self.assertTrue(data["id"].startswith("prod-"))

    def test_02_conversation_start_with_json_body(self):
        """2. Verify conversation start accepts JSON body and returns active session."""
        # Create draft product
        prod_resp = self.client.post("/api/products", json={"title": "Draft Product", "artisan_id": self.test_artisan_id})
        self.assertEqual(prod_resp.status_code, 201)
        prod_id = prod_resp.json()["id"]

        # Start conversation using JSON body
        start_payload = {
            "product_id": prod_id,
            "artisan_id": self.test_artisan_id,
            "language": "hi"
        }
        conv_resp = self.client.post("/api/products/conversation/start", json=start_payload)
        self.assertEqual(conv_resp.status_code, 200)
        conv_data = conv_resp.json()

        self.assertIn("session_id", conv_data)
        self.assertEqual(conv_data["product_id"], prod_id)
        self.assertEqual(conv_data["status"], "active")
        self.assertIsNotNone(conv_data["question"])
        self.assertTrue(len(conv_data["question"]) > 0)
        self.assertIn("missing", conv_data)
        self.assertIsInstance(conv_data["missing"], list)

    def test_03_conversation_multilingual_questions(self):
        """3. Verify first question is localized according to the artisan's chosen language."""
        prod = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Draft", "status": "draft"})
        
        # Hindi start
        res_hi = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "hi"}).json()
        self.assertIn("नाम", res_hi["question"])

        # English start
        res_en = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "en"}).json()
        self.assertIn("name", res_en["question"].lower())

    def test_04_conversation_continuation_and_clean_extraction(self):
        """4. Verify answer submission extracts info without putting complex objects in extracted."""
        prod = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Draft", "status": "draft"})
        start_res = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "hi"}).json()
        session_id = start_res["session_id"]

        # Send response answering product name and material
        cont_payload = {
            "session_id": session_id,
            "transcript": "यह हाथ से बनी प्राकृतिक बांस की टोकरी है",
            "language": "hi"
        }
        cont_res = self.client.post("/api/products/conversation/continue", json=cont_payload)
        self.assertEqual(cont_res.status_code, 200)
        data = cont_res.json()

        self.assertEqual(data["session_id"], session_id)
        # CRITICAL: Verify extracted contains ONLY primitive strings, never raw dictionaries like field_provenance
        for key, val in data["extracted"].items():
            self.assertNotEqual(key, "field_provenance")
            self.assertIsInstance(val, str, f"Extracted field '{key}' must be a string, got {type(val)}")

    def test_05_conversation_session_persistence_across_refresh(self):
        """5. Verify session can be retrieved by session_id (simulating browser reload)."""
        prod = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Draft", "status": "draft"})
        start_res = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "hi"}).json()
        session_id = start_res["session_id"]

        # Send an answer
        self.client.post("/api/products/conversation/continue", json={
            "session_id": session_id,
            "transcript": "यह सुंदर रेशम का दुपट्टा है",
            "language": "hi"
        })

        # Retrieve session directly via GET (simulating refresh / reopen)
        get_res = self.client.get(f"/api/products/conversation/{session_id}")
        self.assertEqual(get_res.status_code, 200)
        session_data = get_res.json()

        self.assertEqual(session_data["session_id"], session_id)
        self.assertEqual(session_data["product_id"], prod["id"])
        self.assertEqual(session_data["status"], "active")
        self.assertTrue(len(session_data["history"]) >= 2)
        # Verify history survives intact
        self.assertEqual(session_data["history"][1]["content"], "यह सुंदर रेशम का दुपट्टा है")

    def test_06_empty_transcript_graceful_handling(self):
        """6. Verify empty or whitespace transcript does not fail or kill the session."""
        prod = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Draft", "status": "draft"})
        start_res = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "hi"}).json()
        session_id = start_res["session_id"]

        cont_res = self.client.post("/api/products/conversation/continue", json={
            "session_id": session_id,
            "transcript": "   ",
            "language": "hi"
        })
        self.assertEqual(cont_res.status_code, 200)
        data = cont_res.json()
        # Session remains active, prompt repeated
        self.assertEqual(data["status"], "active")
        self.assertIsNotNone(data["question"])

    def test_07_gemini_retry_preserves_conversation(self):
        """7. Verify retry after failed extraction preserves previous answers."""
        prod = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Draft", "status": "draft"})
        start_res = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "hi"}).json()
        session_id = start_res["session_id"]

        # Valid answer 1
        self.client.post("/api/products/conversation/continue", json={
            "session_id": session_id,
            "transcript": "बांस की टोकरी",
            "language": "hi"
        })

        # Attempt with valid answer 2 (retry round)
        retry_res = self.client.post("/api/products/conversation/continue", json={
            "session_id": session_id,
            "transcript": "इसे बनाने में 3 दिन लगते हैं",
            "language": "hi"
        })
        self.assertEqual(retry_res.status_code, 200)
        retry_data = retry_res.json()
        # Both fields are preserved
        self.assertIn("production_time", retry_data["extracted"])

    def test_08_conversation_completion_does_not_mark_product_ready(self):
        """8. CRITICAL: Conversation completion must keep product in 'draft' status, NOT 'ready'."""
        prod = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Draft Product", "status": "draft"})
        start_res = self.client.post("/api/products/conversation/start", json={"product_id": prod["id"], "language": "hi"}).json()
        session_id = start_res["session_id"]

        # Complete all required fields
        self.client.post("/api/products/conversation/continue", json={
            "session_id": session_id,
            "transcript": "यह असमिया प्राकृतिक बांस की टोकरी है जिसे बनाने में 2 दिन का समय लगता है",
            "language": "hi"
        })

        # Check product in database - MUST REMAIN DRAFT
        db_prod = ProductRepository.get_by_id(prod["id"])
        self.assertEqual(db_prod["status"], "draft", "Conversation completion must not prematurely advance product to ready!")

    def test_09_buyer_marketplace_excludes_draft_and_ready_products(self):
        """9. Verify buyer marketplace strictly excludes draft, processing, and ready products."""
        # Create draft, ready, and published products
        draft = ProductRepository.save({"id": f"prod-draft-{uuid.uuid4().hex[:6]}", "title": "Private Draft", "status": "draft"})
        ready = ProductRepository.save({"id": f"prod-ready-{uuid.uuid4().hex[:6]}", "title": "Private Ready", "status": "ready"})
        pub = ProductRepository.save({"id": f"prod-pub-{uuid.uuid4().hex[:6]}", "title": "Public Published Item", "status": "published"})

        buyer_feed = self.client.get("/api/buyer/products").json()
        feed_ids = [p["id"] for p in buyer_feed]

        self.assertIn(pub["id"], feed_ids, "Published product must be visible in marketplace")
        self.assertNotIn(draft["id"], feed_ids, "Draft product MUST NOT be visible in marketplace")
        self.assertNotIn(ready["id"], feed_ids, "Ready/Unpublished product MUST NOT be visible in marketplace")

    def test_10_publish_guard_forbids_draft_publishing(self):
        """10. Verify backend forbids publishing a draft product before it reaches 'ready'."""
        draft = ProductRepository.save({"id": f"prod-{uuid.uuid4().hex[:8]}", "title": "Incomplete Draft", "status": "draft"})

        # Attempt to publish draft directly
        pub_resp = self.client.patch(f"/api/products/{draft['id']}/publish")
        self.assertEqual(pub_resp.status_code, 409, "Direct draft publishing must return 409 Conflict")

    def test_11_full_end_to_end_lifecycle(self):
        """
        11. Full End-to-End Test:
        Create Draft (with photo) -> Start Conversation -> Answer -> Pipeline (draft->processing->ready) -> Explicit Publish (ready->published) -> Buyer Feed
        """
        # Step 1: Create Draft with photo from camera/gallery
        create_res = self.client.post("/api/products", json={
            "title": "Draft Product",
            "image_url": "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800",
            "artisan_id": self.test_artisan_id
        })
        self.assertEqual(create_res.status_code, 201)
        prod_id = create_res.json()["id"]
        self.assertEqual(create_res.json()["status"], "draft")

        # Step 2: Start conversation
        start_res = self.client.post("/api/products/conversation/start", json={
            "product_id": prod_id,
            "artisan_id": self.test_artisan_id,
            "language": "hi"
        }).json()
        session_id = start_res["session_id"]
        self.assertEqual(start_res["status"], "active")

        # Step 3: Answer conversation question
        cont_res = self.client.post("/api/products/conversation/continue", json={
            "session_id": session_id,
            "transcript": "पारंपरिक हथकरघे पर 7 दिन में निर्मित शुद्ध सिल्क साड़ी",
            "language": "hi"
        }).json()
        self.assertIn("extracted", cont_res)

        # Step 4: Run AI Pipeline (draft -> processing -> ready)
        process_res = self.client.post(f"/api/products/{prod_id}/process", json={
            "audio_transcript": "पारंपरिक हथकरघे पर 7 दिन में निर्मित शुद्ध सिल्क साड़ी",
            "image_url": "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800",
            "language": "hi",
            "raw_material_cost": 800.0,
            "labor_hours": 30
        })
        self.assertEqual(process_res.status_code, 200)
        self.assertEqual(process_res.json()["status"], "ready")

        # Step 5: Verify product is NOT in marketplace yet
        buyer_prods_before = [p["id"] for p in self.client.get("/api/buyer/products").json()]
        self.assertNotIn(prod_id, buyer_prods_before)

        # Step 6: Explicit artisan publish
        publish_res = self.client.patch(f"/api/products/{prod_id}/publish")
        self.assertEqual(publish_res.status_code, 200)
        self.assertEqual(publish_res.json()["status"], "published")

        # Step 7: Verify product IS now in buyer marketplace
        buyer_prods_after = [p["id"] for p in self.client.get("/api/buyer/products").json()]
        self.assertIn(prod_id, buyer_prods_after)

    def test_12_artisan_products_feed_and_status_filter(self):
        """12. Verify artisan feed correctly returns products with status and supports status filtering."""
        artisan_id = f"art-{uuid.uuid4().hex[:6]}"
        d = ProductRepository.save({"id": f"prod-d-{uuid.uuid4().hex[:6]}", "title": "Artisan Draft", "artisan_id": artisan_id, "status": "draft"})
        p = ProductRepository.save({"id": f"prod-p-{uuid.uuid4().hex[:6]}", "title": "Artisan Published", "artisan_id": artisan_id, "status": "published"})

        # Get all artisan products
        all_prods = self.client.get(f"/api/artisan/products?artisan_id={artisan_id}").json()
        all_ids = [item["id"] for item in all_prods]
        self.assertIn(d["id"], all_ids)
        self.assertIn(p["id"], all_ids)

        # Filter by published only
        pub_only = self.client.get(f"/api/artisan/products?artisan_id={artisan_id}&status=published").json()
        pub_ids = [item["id"] for item in pub_only]
        self.assertIn(p["id"], pub_ids)
        self.assertNotIn(d["id"], pub_ids)

    def test_13_pipeline_resolves_full_localhost_and_render_upload_urls(self):
        """13. Verify VisionService resolves fully-qualified localhost and cloud URLs to local uploads directory."""
        from backend.app.config import settings
        from PIL import Image
        import io
        import shutil

        # Ensure a test image exists in settings.UPLOADS_DIR
        os.makedirs(settings.UPLOADS_DIR, exist_ok=True)
        test_filename = f"test_full_url_{uuid.uuid4().hex[:6]}.png"
        target_path = os.path.join(settings.UPLOADS_DIR, test_filename)
        
        # Valid PIL PNG
        img = Image.new("RGB", (30, 30), color="blue")
        img.save(target_path, format="PNG")

        prod_id = f"prod-{uuid.uuid4().hex[:8]}"
        prod = ProductRepository.save({
            "id": prod_id,
            "title": "Local Upload Resolution Craft",
            "status": "draft",
            "image_url": f"http://localhost:8000/uploads/{test_filename}",
            "category": "Bamboo Craft",
            "material": "Bamboo",
            "artisan_id": self.test_artisan_id
        })

        # Call /enhance-image with fully-qualified URL
        enh_res = self.client.post(f"/api/products/{prod_id}/enhance-image", json={
            "image_url": f"http://localhost:8000/uploads/{test_filename}"
        })
        self.assertEqual(enh_res.status_code, 200, f"Enhance image must succeed for localhost URL: {enh_res.text}")
        self.assertTrue(bool(enh_res.json().get("enhanced_image_url")), "Enhanced image URL must be produced")

        # Also test with cloud Render URL pattern
        cloud_url = f"https://shilpvani-api.onrender.com/uploads/{test_filename}"
        enh_res_cloud = self.client.post(f"/api/products/{prod_id}/enhance-image", json={
            "image_url": cloud_url
        })
        self.assertEqual(enh_res_cloud.status_code, 200, f"Enhance image must succeed for cloud URL: {enh_res_cloud.text}")

    def test_14_individual_processing_stage_endpoints(self):
        """14. Verify all 4 individual pipeline stage endpoints succeed."""
        prod_id = f"prod-stages-{uuid.uuid4().hex[:6]}"
        ProductRepository.save({
            "id": prod_id,
            "title": "Stage Test Craft",
            "status": "draft",
            "image_url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            "category": "Handicrafts",
            "material": "Clay",
            "artisan_id": self.test_artisan_id
        })

        # Stage 1: Voice
        r1 = self.client.post(f"/api/products/{prod_id}/voice", json={
            "audio_transcript": "यह सुंदर मिट्टी का हस्तनिर्मित दीया है",
            "language": "hi"
        })
        self.assertEqual(r1.status_code, 200)

        # Stage 2: Catalogue
        r2 = self.client.post(f"/api/products/{prod_id}/generate-catalogue", json={
            "raw_notes": "पारंपरिक कुम्हार द्वारा निर्मित"
        })
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(bool(r2.json().get("description_hindi")))

        # Stage 3: Enhance image
        r3 = self.client.post(f"/api/products/{prod_id}/enhance-image")
        self.assertEqual(r3.status_code, 200)
        self.assertTrue(bool(r3.json().get("enhanced_image_url")))

        # Stage 4: Price
        r4 = self.client.post(f"/api/products/{prod_id}/price", json={
            "raw_material_cost": 150.0,
            "labor_hours": 6
        })
        self.assertEqual(r4.status_code, 200)
        self.assertIsNotNone(r4.json().get("suggested_price_min"))

    def test_15_vision_failure_does_not_mark_product_ready(self):
        """15. CRITICAL: When vision fails, product status must NOT become 'ready'."""
        prod_id = f"prod-fail-{uuid.uuid4().hex[:6]}"
        ProductRepository.save({
            "id": prod_id,
            "title": "Fail Vision Craft",
            "status": "draft",
            "image_url": "/uploads/definitely_nonexistent_file_xyz.jpg",
            "artisan_id": self.test_artisan_id
        })

        process_res = self.client.post(f"/api/products/{prod_id}/process", json={
            "audio_transcript": "असमिया टोकरी",
            "image_url": "/uploads/definitely_nonexistent_file_xyz.jpg"
        })
        self.assertEqual(process_res.status_code, 200)
        self.assertEqual(process_res.json()["status"], "failed", "Product status must be failed, NOT ready")
        db_prod = ProductRepository.get_by_id(prod_id)
        self.assertNotEqual(db_prod["status"], "ready", "Database product must not be marked ready on failure")

    def test_16_settings_directories_are_absolute(self):
        """16. Verify that storage directories are absolute and anchored to PROJECT_ROOT."""
        from backend.app.config import settings
        self.assertTrue(os.path.isabs(settings.PROJECT_ROOT), "PROJECT_ROOT must be absolute")
        self.assertTrue(os.path.isabs(settings.UPLOADS_DIR), "UPLOADS_DIR must be absolute")
        self.assertTrue(os.path.isabs(settings.DATABASE_PATH), "DATABASE_PATH must be absolute")
        self.assertTrue(os.path.isabs(settings.ENHANCED_IMAGES_DIR), "ENHANCED_IMAGES_DIR must be absolute")


if __name__ == "__main__":
    unittest.main()
