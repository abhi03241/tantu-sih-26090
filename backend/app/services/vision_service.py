"""
Vision Service Layer for TANTU Backend
Abstracts Team Member R's AI Vision and Image Enhancement module.
"""
import logging
import os
from typing import Dict, Any, Optional
from backend.app.config import settings
from ai.vision.image_enhancer import enhance_artisan_image

logger = logging.getLogger("tantu.vision_service")


class VisionService:
    """
    Orchestrates Computer Vision operations: background noise removal, studio lighting,
    and high-resolution upscaling for catalog images.
    """

    @classmethod
    def enhance_image(cls, image_url: Optional[str], prompt: Optional[str] = None) -> Dict[str, Any]:
        """
        Enhances raw product photo into professional studio-grade catalog display image.
        Resolves uploaded file paths using configured UPLOADS_DIR.
        """
        source_image = image_url
        # The API stores uploaded files as browser-renderable `/uploads/...` URLs
        # (or fully-qualified http(s)://.../uploads/... URLs when hydrated by clients).
        # Resolve to actual local file path using configured UPLOADS_DIR.
        if image_url and isinstance(image_url, str):
            if "/uploads/" in image_url:
                # Strip query params and extract filename
                filename = os.path.basename(image_url.split("?")[0])
                search_dirs = [
                    settings.UPLOADS_DIR,
                    os.path.join(getattr(settings, "PROJECT_ROOT", ""), "backend", "uploads"),
                    os.path.join(getattr(settings, "PROJECT_ROOT", ""), "backend", "app", "uploads"),
                    os.path.abspath("backend/uploads"),
                ]
                for d in search_dirs:
                    if d:
                        candidate = os.path.abspath(os.path.join(d, filename))
                        if os.path.isfile(candidate):
                            source_image = candidate
                            logger.info(f"[VisionService] Resolved local upload at {candidate}")
                            break
                else:
                    logger.warning(f"[VisionService] Uploaded file '{filename}' not found in candidate upload directories")

        try:
            # Uploaded local files use the deterministic local CV pipeline even
            # in MOCK_AI mode, so the artisan receives a real processed asset.
            # Remote URLs remain in explicit mock mode without external AI keys.
            use_mock = settings.MOCK_AI and not (
                isinstance(source_image, str) and os.path.isfile(source_image)
            )
            result = enhance_artisan_image(
                image_url=source_image,
                prompt=prompt,
                mock=use_mock,
            )
            result["processing_mode"] = "mock" if use_mock else "local_cv"
            return result
        except Exception as e:
            logger.error(f"[VisionService] Error enhancing image: {e}")
            return {
                "status": "error",
                "original_image_url": image_url,
                "enhanced_image_url": None,
                "error": str(e),
            }
