import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { DEMO_SAMPLE_CRAFTS } from '../../constants/categories';
import { LANGUAGES } from '../../constants/languages';
import { productService } from '../../services/products';
import { PRODUCT_STATUSES } from '../../services/mockData';
import confetti from 'canvas-confetti';
import {
  Camera, Upload, Trash2, RefreshCw, Mic, MicOff, Sparkles, Check, CheckCircle2,
  ArrowRight, ArrowLeft, RotateCcw, Volume2, Edit3, Image as ImageIcon,
  Save, AlertCircle, Layers, Ruler, Clock, Heart, FileText, X, MessageSquare,
  HelpCircle, Shield, TrendingUp, Tag, List, ChevronDown, ChevronUp
} from 'lucide-react';

export default function AddProductWizard() {
  const { artisanProfile, language, navigateTo, showToast, speakText, refreshData, t } = useApp();

  // Wizard Steps:
  // 1 = Photo (Checkpoint 3)
  // 2 = Voice / Text Input - Conversation Mode (Checkpoint 4)
  // 3 = AI Processing (Checkpoint 5)
  // 4 = Catalogue Review with Provenance & Pricing (Checkpoint 6)
  // 5 = Published / Saved Celebration
  const [currentStep, setCurrentStep] = useState(1);

  // Required fields for conversation (matches backend)
  const REQUIRED_FIELDS = ["title", "category", "material", "production_time"];
  const FIELD_LABELS = {
    title: "नाम",
    category: "श्रेणी",
    material: "सामग्री",
    production_time: "निर्माण समय",
    dimensions: "माप",
    story: "कहानी",
    tags: "टैग"
  };

  // CHECKPOINT 3: PHOTO STATE
  const [photoUrl, setPhotoUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const fileInputRef = useRef(null);    // gallery — no capture hint
  const cameraInputRef = useRef(null);  // camera — capture="environment" for mobile

  // CHECKPOINT 4: CONVERSATION STATE (replaces old voice/text state)
  const [conversationSession, setConversationSession] = useState(null);
  const [conversationHistory, setConversationHistory] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState('');
  const [extractedFields, setExtractedFields] = useState({});
  const [missingFields, setMissingFields] = useState([]);
  const [uncertainFields, setUncertainFields] = useState({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [textFallback, setTextFallback] = useState('');
  const [inputMode, setInputMode] = useState('voice'); // 'voice' | 'text'
  const [voiceError, setVoiceError] = useState('');
  const [conversationLoading, setConversationLoading] = useState(false);
  const speechRecognitionRef = useRef(null);
  const timerRef = useRef(null);

  // CHECKPOINT 5: AI PROCESSING STATE
  const [aiStages, setAiStages] = useState([
    { id: 1, name: 'Understanding your product...', nameHi: 'आपके उत्पाद को समझ रहे हैं...', status: 'pending' },
    { id: 2, name: 'Creating your catalogue...', nameHi: 'आपका कैटलॉग तैयार कर रहे हैं...', status: 'pending' },
    { id: 3, name: 'Improving your product photo...', nameHi: 'उत्पाद का फोटो बेहतर बना रहे हैं...', status: 'pending' },
    { id: 4, name: 'Preparing your price suggestion...', nameHi: 'उचित मूल्य का सुझाव तैयार कर रहे हैं...', status: 'pending' }
  ]);
  const [aiProgress, setAiProgress] = useState(0);
  const [aiError, setAiError] = useState('');

  // CHECKPOINT 6: CATALOGUE REVIEW STATE
  const [generatedProduct, setGeneratedProduct] = useState(null);
  const [rawMaterialCost, setRawMaterialCost] = useState('300');
  const [laborHours, setLaborHours] = useState('16');
  const [finalPrice, setFinalPrice] = useState('');
  const [viewEnhanced, setViewEnhanced] = useState(true);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  const [lastAction, setLastAction] = useState('publish'); // 'publish' | 'saved'
  const [showProvenance, setShowProvenance] = useState(false);
  const [showPricingBreakdown, setShowPricingBreakdown] = useState(false);

  useEffect(() => {
    // Restore any active conversation session from sessionStorage on page reload
    try {
      const saved = sessionStorage.getItem('shilpvani_active_conversation');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.session && parsed.session.session_id && parsed.currentStep === 2) {
          setConversationSession(parsed.session);
          setConversationHistory(parsed.history || parsed.session.history || []);
          setCurrentQuestion(parsed.currentQuestion || parsed.session.question || '');
          setExtractedFields(parsed.extractedFields || parsed.session.extracted || {});
          setMissingFields(parsed.missingFields || parsed.session.missing || []);
          setUncertainFields(parsed.uncertainFields || parsed.session.uncertain || {});
          if (parsed.photoUrl) setPhotoUrl(parsed.photoUrl);
          setCurrentStep(2);
        }
      }
    } catch (e) {
      console.warn("Failed to restore conversation session:", e);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (speechRecognitionRef.current) {
        try { speechRecognitionRef.current.stop(); } catch (_) {}
        speechRecognitionRef.current = null;
      }
    };
  }, []);

  // Sync active conversation state to sessionStorage
  useEffect(() => {
    if (conversationSession && conversationSession.session_id && currentStep === 2) {
      try {
        sessionStorage.setItem('shilpvani_active_conversation', JSON.stringify({
          session: conversationSession,
          history: conversationHistory,
          photoUrl,
          currentStep,
          currentQuestion,
          extractedFields,
          missingFields,
          uncertainFields
        }));
      } catch (e) {}
    }
  }, [conversationSession, conversationHistory, photoUrl, currentStep, currentQuestion, extractedFields, missingFields, uncertainFields]);

  // -------------------------------------------------------------
  // CHECKPOINT 3: PHOTO HANDLING
  // -------------------------------------------------------------
  const handleSelectSample = (sample) => {
    setPhotoError('');
    setSelectedFile(null);
    setPhotoUrl(sample.imageUrl);
    const transcriptMap = {
      en: sample.voiceTranscriptEn,
      hi: sample.voiceTranscriptHi,
      bn: sample.voiceTranscriptBn,
      mr: sample.voiceTranscriptMr,
      as: sample.voiceTranscriptAs,
      ta: sample.voiceTranscriptTa,
      te: sample.voiceTranscriptTe,
    };
    setTranscript(transcriptMap[language] || sample.voiceTranscriptHi || sample.voiceTranscriptEn);
    showToast(`चुना गया: ${sample.title.split(' ')[0]}`, 'info');
  };

  const handleFileUpload = (e) => {
    setPhotoError('');
    const file = e.target.files[0];
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setPhotoError('कृपया केवल JPG, PNG या WEBP फोटो चुनें।');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setPhotoError('फोटो 10 MB से छोटी होनी चाहिए।');
      e.target.value = '';
      return;
    }

    setPhotoLoading(true);
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const preview = new Image();
      preview.onload = () => {
        if (preview.width < 50 || preview.height < 50) {
          setPhotoLoading(false);
          setPhotoError('फोटो कम से कम 50 x 50 पिक्सेल की होनी चाहिए।');
          return;
        }
        setSelectedFile(file);
        setPhotoUrl(uploadEvent.target.result);
        setPhotoLoading(false);
        showToast('फोटो लोड हो गया!', 'success');
      };
      preview.onerror = () => {
        setPhotoLoading(false);
        setPhotoError('यह फोटो पढ़ी नहीं जा सकी। कृपया दूसरी फोटो चुनें।');
      };
      preview.src = uploadEvent.target.result;
    };
    reader.onerror = () => {
      setPhotoLoading(false);
      setPhotoError('फोटो पढ़ने में समस्या हुई। कृपया पुनः प्रयास करें।');
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    try { sessionStorage.removeItem('shilpvani_active_conversation'); } catch (_) {}
    setSelectedFile(null);
    setPhotoUrl('');
    setPhotoError('कृपया आगे बढ़ने के लिए एक फोटो चुनें या अपलोड करें।');
  };

  const handleProceedToVoice = () => {
    if (!photoUrl) {
      setPhotoError('कृपया आगे बढ़ने के लिए उत्पाद का एक फोटो अपलोड करें।');
      return;
    }
    setPhotoError('');
    startConversation();
  };

  // -------------------------------------------------------------
  // CHECKPOINT 4: CONVERSATION MODE - Multi-turn artisan conversation
  // -------------------------------------------------------------
  const startConversation = async () => {
    if (conversationLoading) return;
    setConversationLoading(true);
    setVoiceError('');
    try {
      // First create a private product record with the photo in DRAFT status
      const baseProduct = {
        title: 'Draft Product',
        description_english: '',
        description_hindi: '',
        category: '',
        material: '',
        dimensions: null,
        production_time: null,
        tags: [],
        story: null,
        image_url: photoUrl,
        artisan_id: artisanProfile.id,
        artisan_name: artisanProfile.name,
        location: artisanProfile.location,
        status: PRODUCT_STATUSES.DRAFT
      };

      const processingProduct = await productService.createProduct(baseProduct);
      const productId = processingProduct.id;

      // If user selected a local file, upload it immediately
      let currentImageUrl = photoUrl;
      if (selectedFile) {
        try {
          const uploaded = await productService.uploadImage(productId, selectedFile);
          if (uploaded && uploaded.image_url) {
            currentImageUrl = uploaded.image_url;
            setPhotoUrl(currentImageUrl);
          }
        } catch (uploadErr) {
          console.warn("Image upload warning:", uploadErr);
        }
      }

      // Start conversation session with the product ID and artisan's language
      const session = await productService.startConversation(productId, artisanProfile.id, language);

      setConversationSession(session);
      setConversationHistory(session.history || []);
      setCurrentQuestion(session.question);
      setExtractedFields(session.extracted || {});
      setMissingFields(session.missing || []);
      setUncertainFields(session.uncertain || {});

      setCurrentStep(2);
      speakText(session.question || "अपने शिल्प के बारे में बताना शुरू करें।");
    } catch (err) {
      console.error("Start conversation error:", err);
      setVoiceError("बातचीत शुरू करने में समस्या आई। कृपया पुनः प्रयास करें।");
    } finally {
      setConversationLoading(false);
    }
  };

  const handleToggleRecord = () => {
    setVoiceError('');
    if (isRecording) {
      // Stop recording
      setIsRecording(false);
      clearInterval(timerRef.current);
      if (speechRecognitionRef.current) {
        speechRecognitionRef.current.stop();
      }
      if (transcript.trim()) {
        showToast(t('recordedSuccess'), 'success');
      } else {
        setVoiceError('आवाज़ समझ में नहीं आई। कृपया फिर से बोलें या नीचे लिखकर विवरण दें।');
      }
    } else {
      // Start recording
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);

      // Reuse existing recognition instance if still valid, to avoid re-prompting for mic permission
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRecognition) {
        try {
          // Only create a new SpeechRecognition instance if we don't already have one
          if (!speechRecognitionRef.current) {
            const recognition = new SpeechRecognition();
            recognition.continuous = true;
            recognition.interimResults = true;
            const langObj = LANGUAGES.find(l => l.code === language);
            recognition.lang = langObj ? langObj.locale : (language === 'en' ? 'en-IN' : 'hi-IN');

            recognition.onresult = (event) => {
              let current = '';
              for (let i = 0; i < event.results.length; i++) {
                current += event.results[i][0].transcript;
              }
              if (current) {
                setTranscript(current);
              }
            };

            recognition.onerror = (err) => {
              console.warn("Speech recognition error:", err);
              setIsRecording(false);
              clearInterval(timerRef.current);
              const message = err.error === 'not-allowed'
                ? 'माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र सेटिंग्स में अनुमति दें या नीचे लिखें।'
                : err.error === 'no-speech'
                  ? 'कोई आवाज़ नहीं मिली। फिर से बोलें या नीचे लिखें।'
                  : 'आवाज़ पहचान में समस्या हुई। कृपया फिर से प्रयास करें या नीचे लिखें।';
              setVoiceError(message);
            };

            recognition.onend = () => {
              // Auto-restart only if we're still in recording mode (continuous recording)
              // This prevents the browser from silently stopping mid-session
              if (isRecording) {
                try { recognition.start(); } catch (_) {}
              }
            };

            speechRecognitionRef.current = recognition;
          }

          speechRecognitionRef.current.start();
        } catch (e) {
          console.warn("Speech recognition failed:", e);
          setIsRecording(false);
          clearInterval(timerRef.current);
          setVoiceError("ब्राउज़र में ध्वनि पहचान उपलब्ध नहीं है। कृपया नीचे लिखकर दर्ज करें।");
        }
      } else {
        // Speech API not supported in browser environment: fallback to text mode cleanly
        setTimeout(() => {
          setIsRecording(false);
          clearInterval(timerRef.current);
          setInputMode('text');
          setVoiceError("इस ब्राउज़र में सीधा माइक उपलब्ध नहीं है। कृपया लिखकर बताएं।");
        }, 1200);
      }
    }
  };

  const submitConversationResponse = async () => {
    if (conversationLoading) return; // Prevent duplicate concurrent submissions
    const responseText = inputMode === 'text' ? textFallback : transcript;
    if (!responseText || !responseText.trim()) {
      setVoiceError('कृपया कुछ बोलें या लिखें।');
      return;
    }

    if (!conversationSession) {
      setVoiceError('सत्र नहीं मिला। कृपया पुनः प्रारंभ करें।');
      return;
    }

    setConversationLoading(true);
    setVoiceError('');

    try {
      const result = await productService.continueConversation(
        conversationSession.session_id,
        responseText.trim(),
        language
      );

      if (result.error && result.status === 'failed') {
        setVoiceError(result.error);
        return;
      }

      // Update session state
      setConversationSession(result);
      setConversationHistory(result.history || conversationHistory);

      if (result.error) {
        // Recoverable warning with active question
        setVoiceError(result.error);
      }

      if (result.status === 'completed') {
        // All fields collected - proceed to AI processing
        setExtractedFields(result.extracted || {});
        setMissingFields([]);
        setUncertainFields(result.uncertain || {});
        setCurrentQuestion(null);

        // Store the product_id from session for next step
        const productId = result.product_id || conversationSession.product_id;

        // Start AI processing with the collected data
        await startAiProcessingWithConversation(productId, result.extracted);
      } else {
        // Continue conversation - ask next question
        setCurrentQuestion(result.question);
        setExtractedFields(result.extracted || {});
        setMissingFields(result.missing || []);
        setUncertainFields(result.uncertain || {});

        // Add assistant question to history
        setConversationHistory(prev => [...prev, { role: 'assistant', content: result.question }]);

        speakText(result.question);
      }

      // Clear input
      setTranscript('');
      setTextFallback('');
    } catch (err) {
      console.error("Continue conversation error:", err);
      setVoiceError("प्रतिक्रिया भेजने में समस्या आई। आपके पिछले जवाब सुरक्षित हैं, कृपया पुनः प्रयास करें।");
    } finally {
      setConversationLoading(false);
    }
  };

  const effectiveNarrative = inputMode === 'text' ? textFallback : transcript;

  // -------------------------------------------------------------
  // CHECKPOINT 5: AI PROCESSING PIPELINE (with conversation data)
  // -------------------------------------------------------------
  const startAiProcessingWithConversation = async (productId, conversationData) => {
    setCurrentStep(3);
    setAiError('');
    setAiProgress(10);
    setAiStages([
      { id: 1, name: 'Understanding your product...', nameHi: 'आपके उत्पाद को समझ रहे हैं...', status: 'pending' },
      { id: 2, name: 'Creating your catalogue...', nameHi: 'आपका कैटलॉग तैयार कर रहे हैं...', status: 'pending' },
      { id: 3, name: 'Improving your product photo...', nameHi: 'उत्पाद का फोटो बेहतर बना रहे हैं...', status: 'pending' },
      { id: 4, name: 'Preparing your price suggestion...', nameHi: 'उचित मूल्य का सुझाव तैयार कर रहे हैं...', status: 'pending' }
    ]);
    speakText("ShilpVani AI आपके उत्पाद का विश्लेषण कर रहा है।");

    let currentImageUrl = photoUrl;
    try {
      // 0. Ensure uploaded image is stored on server if a file was selected
      if (selectedFile) {
        try {
          const uploaded = await productService.uploadImage(productId, selectedFile);
          if (uploaded && uploaded.image_url) {
            currentImageUrl = uploaded.image_url;
            setPhotoUrl(currentImageUrl);
          }
        } catch (uploadErr) {
          console.warn("Image upload warning in processing step:", uploadErr);
        }
      }

      // Build transcript from conversation history
      const fullTranscript = conversationHistory
        .filter(h => h.role === 'user')
        .map(h => h.content)
        .join(' ');

      // Stage 1: Understanding your product (Voice NLP & transcript attribute extraction)
      updateStage(1, 'in-progress');
      setAiProgress(20);
      let stage1Result = {};
      try {
        stage1Result = await productService.processVoice(productId, {
          audio_transcript: fullTranscript || effectiveNarrative || conversationData?.story || 'हस्तनिर्मित शिल्प',
          language
        });
        updateStage(1, 'completed');
        setAiProgress(35);
      } catch (err1) {
        console.warn("Stage 1 voice processing error, continuing with conversation data:", err1);
        updateStage(1, 'completed');
        setAiProgress(35);
      }

      // Stage 2: Creating your catalogue (Gemini Marketing & Cultural Story Enrichment)
      updateStage(2, 'in-progress');
      setAiProgress(45);
      let stage2Result = {};
      try {
        const rawNotes = fullTranscript || conversationData?.story || stage1Result?.description_english || '';
        stage2Result = await productService.generateCatalogue(productId, { raw_notes: rawNotes });
        updateStage(2, 'completed');
        setAiProgress(65);
      } catch (err2) {
        console.warn("Stage 2 catalogue generation error, continuing with available data:", err2);
        updateStage(2, 'completed');
        setAiProgress(65);
      }

      // Stage 3: Improving your product photo (Vision Background Removal & Lighting)
      updateStage(3, 'in-progress');
      setAiProgress(70);
      let stage3Result = {};
      try {
        stage3Result = await productService.enhanceImage(productId, {
          image_url: currentImageUrl,
          prompt: 'Clean studio backdrop with soft warm lighting'
        });
        if (stage3Result.status === 'error' || (!stage3Result.enhanced_image_url && !stage3Result.image_url)) {
          throw new Error(stage3Result.error || 'फोटो संवर्द्धन पूरा नहीं हो सका।');
        }
        updateStage(3, 'completed');
        setAiProgress(85);
      } catch (err3) {
        console.error("Stage 3 vision error:", err3);
        updateStage(3, 'failed');
        const errDetail = err3.message || 'फोटो संवर्द्धन में त्रुटि।';
        setAiError(`फोटो सुधारने में समस्या आई: ${errDetail}। आपके बातचीत के उत्तर सुरक्षित हैं।`);
        return; // Halt and show clear error state with retry button
      }

      // Stage 4: Preparing your price suggestion (Fair Price Recommendation Engine)
      updateStage(4, 'in-progress');
      setAiProgress(90);
      let stage4Result = {};
      try {
        stage4Result = await productService.calculatePrice(productId, {
          raw_material_cost: Number(rawMaterialCost) || 300,
          labor_hours: Number(laborHours) || 16
        });
        updateStage(4, 'completed');
        setAiProgress(100);
      } catch (err4) {
        console.warn("Stage 4 pricing calculation error, using defaults:", err4);
        updateStage(4, 'completed');
        setAiProgress(100);
      }

      // Advance product lifecycle to READY in backend now that all processing stages have completed
      try {
        await productService.updateProduct(productId, { status: PRODUCT_STATUSES.READY });
      } catch (e) {
        console.warn("Failed to mark status ready in backend:", e);
      }

      // Merge all stage results with conversation data
      const finalProduct = {
        ...conversationData,
        ...stage1Result,
        ...stage2Result,
        ...stage3Result,
        ...stage4Result,
        id: productId,
        status: PRODUCT_STATUSES.READY,
        image_url: currentImageUrl,
        enhanced_image_url: stage3Result?.enhanced_image_url || currentImageUrl,
        suggested_price_min: stage4Result?.suggested_price_min || 500,
        suggested_price_max: stage4Result?.suggested_price_max || 900,
        final_price: stage4Result?.suggested_price_min ? String(stage4Result.suggested_price_min) : (finalPrice || '500'),
        created_at: new Date().toISOString()
      };

      setFinalPrice(finalProduct.final_price ? String(finalProduct.final_price) : '');
      setGeneratedProduct(finalProduct);
      setEditFormData(finalProduct);

      await delay(600);
      setCurrentStep(4);
      speakText("आपका कैटलॉग तैयार है! कृपया विवरण की समीक्षा करें।");
    } catch (err) {
      console.error("AI Pipeline general error:", err);
      setAiError(err.message || "AI प्रसंस्करण के दौरान समस्या आई। कृपया पुनः प्रयास करें।");
    }
  };

  const retryAiProcessing = async () => {
    const activeId = draftProductId || conversationSession?.product_id;
    if (activeId) {
      await startAiProcessingWithConversation(activeId, extractedFields);
    }
  };

  const startAiProcessing = async () => {
    await retryAiProcessing();
  };

  const updateStage = (stageId, status) => {
    setAiStages(prev => prev.map(s => s.id === stageId ? { ...s, status } : s));
  };

  const delay = (ms) => new Promise(res => setTimeout(res, ms));

  // -------------------------------------------------------------
  // CHECKPOINT 6: SAVE DRAFT & PUBLISH
  // -------------------------------------------------------------
  const handlePublish = async () => {
    try {
      await productService.publishProduct(generatedProduct.id);
      sessionStorage.removeItem('shilpvani_active_conversation');
      await refreshData();   // ← await so product list is updated before the user navigates to my-products
      setLastAction('publish');
      setCurrentStep(5);

      try {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
      } catch (e) {}

      showToast(t('publishedSuccess'), 'success');
      speakText("बधाई! आपका शिल्प सफलतापूर्वक प्रकाशित हो गया है।");
    } catch (e) {
      showToast("प्रकाशित करने में त्रुटि", "error");
    }
  };

  const handleSaveDraft = async () => {
    try {
      // The pipeline already saved this record as ready. Keep it private and
      // preserve its valid status instead of attempting ready -> draft.
      const { status, ...savedFields } = generatedProduct;
      await productService.updateProduct(generatedProduct.id, {
        ...savedFields,
        final_price: finalPrice.trim() ? Number(finalPrice) : null,
        status: status || PRODUCT_STATUSES.READY
      });
      sessionStorage.removeItem('shilpvani_active_conversation');
      await refreshData();   // ← await so product list is updated before the user navigates to my-products
      setLastAction('saved');
      setCurrentStep(5);
      showToast("कैटलॉग बाद के लिए सहेज लिया गया!", "info");
      speakText("आपका शिल्प बाद के लिए सुरक्षित रूप से सहेज लिया गया है।");
    } catch (e) {
      showToast("ड्राफ्ट सहेजने में त्रुटि", "error");
    }
  };

  const handleSaveEditModal = () => {
    setGeneratedProduct(prev => ({
      ...prev,
      ...editFormData,
      suggested_price_min: Number(editFormData.suggested_price_min) || prev.suggested_price_min,
      suggested_price_max: Number(editFormData.suggested_price_max) || prev.suggested_price_max
    }));
    setIsEditModalOpen(false);
    showToast("कैटलॉग विवरण अपडेट कर दिए गए हैं", "success");
  };

  return (
    <div>
      {/* Wizard Progress Dots */}
      {currentStep < 5 && (
        <div className="step-wizard-header">
          <div className="step-indicator-row">
            <div className={`step-dot ${currentStep === 1 ? 'active' : currentStep > 1 ? 'completed' : ''}`}>
              {currentStep > 1 ? <Check size={16} strokeWidth={3} /> : '1'}
            </div>
            <div className={`step-line ${currentStep > 1 ? 'completed' : ''}`} />
            <div className={`step-dot ${currentStep === 2 ? 'active' : currentStep > 2 ? 'completed' : ''}`}>
              {currentStep > 2 ? <Check size={16} strokeWidth={3} /> : '2'}
            </div>
            <div className={`step-line ${currentStep > 2 ? 'completed' : ''}`} />
            <div className={`step-dot ${currentStep === 3 ? 'active' : currentStep > 3 ? 'completed' : ''}`}>
              {currentStep > 3 ? <Check size={16} strokeWidth={3} /> : '3'}
            </div>
            <div className={`step-line ${currentStep > 3 ? 'completed' : ''}`} />
            <div className={`step-dot ${currentStep === 4 ? 'active' : ''}`}>
              4
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          CHECKPOINT 3: PHOTO UPLOAD / PREVIEW / REPLACE / REMOVE
          ========================================================================= */}
      {currentStep === 1 && (
        <div>
          <div style={{ marginBottom: '18px' }}>
            <h2 className="wizard-title">{t('step1Photo')}</h2>
            <p className="wizard-sub">उत्पाद का स्पष्ट फोटो खींचें या गैलरी से चुनें</p>
          </div>

          {photoError && (
            <div style={{ background: '#FEE2E2', border: '1px solid #F87171', color: '#991B1B', padding: '10px 14px', borderRadius: '12px', fontSize: '0.82rem', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} />
              <span>{photoError}</span>
            </div>
          )}

          {/* Photo Preview or Empty Box */}
          {photoUrl ? (
            <div className="photo-preview-box">
              <img src={photoUrl} alt="Product preview" className="photo-preview-img" />
              <div className="photo-preview-overlay">
                <span style={{ fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CheckCircle2 size={16} color="#10B981" />
                  <span>फोटो तैयार</span>
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    onClick={() => fileInputRef.current && fileInputRef.current.click()}
                    style={{ background: 'rgba(255, 255, 255, 0.95)', color: '#0F172A', padding: '5px 12px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <RefreshCw size={12} />
                    <span>बदलें (Replace)</span>
                  </button>
                  <button
                    onClick={handleRemovePhoto}
                    style={{ background: 'rgba(220, 38, 38, 0.95)', color: '#FFFFFF', padding: '5px 10px', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Trash2 size={12} />
                    <span>हटाएं</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="upload-dropzone"
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
            >
              <Camera size={44} color="#EA580C" style={{ marginBottom: '8px' }} />
              <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-main)' }}>
                फोटो खींचें या अपलोड करें
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                PNG, JPG या WEBP समर्थित है
              </div>
            </div>
          )}

          {/* Hidden file inputs: separate camera vs gallery */}
          {/* Camera input – capture hint tells mobile to open rear camera */}
          <input
            type="file"
            ref={cameraInputRef}
            onChange={handleFileUpload}
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
          />
          {/* Gallery input – no capture attribute so file picker opens on desktop and mobile */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/*"
            style={{ display: 'none' }}
          />

          {/* Large Action Buttons */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '20px' }}>
            <button
              className="btn-secondary-large"
              onClick={() => cameraInputRef.current && cameraInputRef.current.click()}
              disabled={photoLoading}
            >
              <Camera size={20} color="#EA580C" />
              <span>{photoLoading ? 'लोड हो रहा...' : t('takePhoto')}</span>
            </button>

            <button
              className="btn-secondary-large"
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
              disabled={photoLoading}
            >
              <Upload size={20} color="#EA580C" />
              <span>{photoLoading ? 'लोड हो रहा...' : t('uploadPhoto')}</span>
            </button>
          </div>

          {/* Quick Demo Sample Picker */}
          <div style={{ marginBottom: '24px' }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '10px' }}>
              या परीक्षण के लिए शिल्प चुनें:
            </div>
            <div className="sample-picker-grid">
              {DEMO_SAMPLE_CRAFTS.map((sample) => (
                <div
                  key={sample.id}
                  className={`sample-craft-card ${photoUrl === sample.imageUrl ? 'selected' : ''}`}
                  onClick={() => handleSelectSample(sample)}
                >
                  <img src={sample.imageUrl} alt={sample.title} className="sample-thumb" />
                  <div className="sample-craft-name">{sample.title.split(' ')[0]} {sample.category.split(' ')[0]}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Proceed Button */}
          <button
            className="btn-primary-large"
            onClick={handleProceedToVoice}
          >
            <span>आगे बढ़ें: उत्पाद की जानकारी दें</span>
            <ArrowRight size={20} />
          </button>
        </div>
      )}

      {/* =========================================================================
          CHECKPOINT 4: MULTI-TURN CONVERSATION MODE
          ========================================================================= */}
      {currentStep === 2 && (
        <div>
          <div style={{ marginBottom: '18px' }}>
            <h2 className="wizard-title">{t('step2Voice')}</h2>
            <p className="wizard-sub">बातचीत के माध्यम से अपने शिल्प का पूरा विवरण दें</p>
          </div>

          {/* Conversation Progress Indicator */}
          <div style={{ marginBottom: '16px', padding: '12px', background: 'var(--vk-surface)', borderRadius: '12px', border: '1px solid var(--vk-hairline)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--vk-ink)' }}>बातचीत की प्रगति</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--vk-green)', fontWeight: 700 }}>
                {missingFields.length === 0 ? 'पूर्ण' : `${REQUIRED_FIELDS.length - missingFields.length}/${REQUIRED_FIELDS.length} क्षेत्र पूर्ण`}
              </span>
            </div>
            <div style={{ height: '6px', background: 'var(--vk-hairline)', borderRadius: '3px', overflow: 'hidden' }}>
              <div style={{ height: '100%', background: 'var(--vk-green)', width: `${((REQUIRED_FIELDS.length - missingFields.length) / REQUIRED_FIELDS.length) * 100}%`, transition: 'width 0.3s ease' }} />
            </div>
          </div>

          {/* Current Question from AI */}
          {currentQuestion && (
            <div style={{ marginBottom: '20px', padding: '16px', background: 'linear-gradient(135deg, var(--vk-green-wash) 0%, #E8F0E9 100%)', borderRadius: '16px', border: '1px solid var(--vk-green-light)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--vk-green)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <MessageSquare size={18} color="#FFFFFF" />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--vk-green)', textTransform: 'uppercase', marginBottom: '4px' }}>शिल्पवाणी पूछ रहा है</div>
                  <p style={{ fontSize: '1rem', color: 'var(--vk-ink)', lineHeight: '1.5', fontWeight: 500 }}>{currentQuestion}</p>
                </div>
                <button
                  onClick={() => speakText(currentQuestion)}
                  style={{ background: 'rgba(255,255,255,0.8)', border: 'none', borderRadius: '8px', padding: '6px', color: 'var(--vk-green)' }}
                  title="सुनें"
                >
                  <Volume2 size={18} />
                </button>
              </div>
            </div>
          )}

          {/* Extracted Fields Summary */}
          {Object.keys(extractedFields).length > 0 && (
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--vk-ink)' }}>पहचाने गए विवरण</span>
                <button
                  onClick={() => setShowProvenance(!showProvenance)}
                  style={{ fontSize: '0.7rem', color: 'var(--vk-green)', background: 'none', border: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  {showProvenance ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>स्रोत देखें</span>
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {Object.entries(extractedFields)
                  .filter(([key, val]) => {
                    if (['field_provenance', 'raw_transcript', 'detected_language', 'sentiment', 'narrative_type'].includes(key)) return false;
                    if (val === null || val === undefined || val === '') return false;
                    return true;
                  })
                  .map(([key, value]) => {
                    const provenance = uncertainFields[key] || {};
                    const displayVal = typeof value === 'object'
                      ? (Array.isArray(value) ? value.join(', ') : '')
                      : String(value || '');
                    if (!displayVal) return null;
                    return (
                      <div key={key} style={{ background: '#FFFFFF', border: '1px solid var(--vk-hairline)', borderRadius: '10px', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '140px', flex: 1 }}>
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--vk-ink-soft)', textTransform: 'uppercase' }}>{FIELD_LABELS[key] || key}</span>
                        <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--vk-ink)' }}>{displayVal}</span>
                        {showProvenance && provenance && provenance.source && (
                          <span style={{ fontSize: '0.6rem', color: (provenance.confidence || 0) > 0.7 ? 'var(--vk-green)' : 'var(--vk-gold)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                            <Shield size={10} />
                            {provenance.source} ({Math.round((provenance.confidence || 0) * 100)}%)
                          </span>
                        )}
                      </div>
                    );
                })}
              </div>
            </div>
          )}

          {voiceError && (
            <div style={{ background: '#FEF3C7', border: '1px solid #F59E0B', color: '#92400E', padding: '10px 14px', borderRadius: '12px', fontSize: '0.82rem', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} />
              <span>{voiceError}</span>
            </div>
          )}

          {/* Voice / Text Mode Toggle */}
          <div style={{ display: 'flex', background: 'var(--primary-100)', padding: '4px', borderRadius: '14px', marginBottom: '18px' }}>
            <button
              onClick={() => setInputMode('voice')}
              disabled={conversationLoading}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: '10px',
                fontSize: '0.82rem',
                fontWeight: 700,
                background: inputMode === 'voice' ? '#FFFFFF' : 'transparent',
                color: inputMode === 'voice' ? 'var(--primary-800)' : 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <Mic size={15} />
              <span>आवाज़ से बताएं (Voice)</span>
            </button>
            <button
              onClick={() => setInputMode('text')}
              disabled={conversationLoading}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: '10px',
                fontSize: '0.82rem',
                fontWeight: 700,
                background: inputMode === 'text' ? '#FFFFFF' : 'transparent',
                color: inputMode === 'text' ? 'var(--primary-800)' : 'var(--text-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <FileText size={15} />
              <span>लिखकर बताएं (Text Fallback)</span>
            </button>
          </div>

          {/* Voice Input Container */}
          {inputMode === 'voice' ? (
            <div className="voice-recorder-container">
              <div className="mic-button-wrapper">
                <button
                  className={`mic-circle-btn ${isRecording ? 'recording' : ''}`}
                  onClick={handleToggleRecord}
                  disabled={conversationLoading}
                >
                  {isRecording ? <MicOff size={42} /> : <Mic size={42} />}
                </button>
                {isRecording && <div className="mic-pulse-wave" />}
              </div>

              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: isRecording ? '#DC2626' : 'var(--text-main)', marginBottom: '6px' }}>
                {isRecording ? `सुन रहे हैं... (00:${recordingSeconds < 10 ? '0' : ''}${recordingSeconds})` : 'माइक दबाकर बोलना शुरू करें'}
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-light)', maxWidth: '320px' }}>
                जैसे: "यह बांस की टोकरी है, असम के सिलचर में 3 दिन में बनी है..."
              </p>

              {isRecording && (
                <div className="voice-waveform-visualizer" style={{ marginTop: '14px' }}>
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                  <div className="wave-bar" />
                </div>
              )}

              {transcript && (
                <div className="transcript-display-box">
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-700)', textTransform: 'uppercase', marginBottom: '4px' }}>
                    पहचानी गई आवाज़:
                  </div>
                  <p style={{ fontSize: '0.9rem', color: 'var(--text-main)', fontStyle: 'italic' }}>
                    "{transcript}"
                  </p>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                    <button
                      onClick={() => speakText(transcript)}
                      style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary-800)', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <Volume2 size={14} />
                      <span>{t('playVoice')}</span>
                    </button>
                    <button
                      onClick={() => setTranscript('')}
                      style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-light)', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      <RotateCcw size={13} />
                      <span>{t('reRecord')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Text Fallback Container */
            <div style={{ background: '#FFFFFF', border: '1.5px solid var(--border-light)', borderRadius: '20px', padding: '18px 16px', marginBottom: '20px' }}>
              <label style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '6px', display: 'block' }}>
                उत्पाद के बारे में संक्षेप में लिखें (हिन्दी या अंग्रेजी):
              </label>
              <textarea
                rows={4}
                value={textFallback}
                onChange={(e) => setTextFallback(e.target.value)}
                placeholder="उदा. यह हाथ से बुना बांस का झूला / टोकरी है। असम के सिलचर में प्राकृतिक बांस से 3 दिन में बना है।"
                style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1.5px solid var(--border-light)', fontSize: '0.9rem' }}
              />
            </div>
          )}

          {/* Navigation Buttons */}
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              className="btn-secondary-large"
              style={{ width: '40%' }}
              onClick={() => setCurrentStep(1)}
              disabled={conversationLoading}
            >
              <ArrowLeft size={18} />
              <span>वापस</span>
            </button>

            <button
              className="btn-primary-large"
              style={{ width: '60%' }}
              onClick={submitConversationResponse}
              disabled={conversationLoading || !effectiveNarrative?.trim()}
            >
              {conversationLoading ? (
                <>
                  <div style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid #fff', borderTopColor: 'transparent', animation: 'spin 1s linear infinite' }} />
                  <span>भेज रहे हैं...</span>
                </>
              ) : (
                <>
                  <ArrowRight size={18} />
                  <span>{missingFields.length === 0 ? 'AI प्रसंस्करण शुरू करें' : 'जवाब दें'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          CHECKPOINT 5: AI PROCESSING SCREEN
          ========================================================================= */}
      {currentStep === 3 && (
        <div className="ai-processing-container" style={{ background: '#1B392E', borderRadius: '12px', padding: '28px 20px 32px 20px', color: '#FFFFFF' }}>
          <div className="ai-processing-header" style={{ textAlign: 'center', marginBottom: '22px' }}>
            <div className="ai-sparkle-badge">
              <Sparkles size={15} />
              <span>ShilpVani MULTIMODAL AI PIPELINE</span>
            </div>
            <h2 className="ai-processing-title" style={{ color: '#FFFFFF', fontSize: '1.3rem', fontWeight: 800, marginTop: '10px', marginBottom: '6px' }}>
              ShilpVani AI विश्लेषण जारी है...
            </h2>
            <p className="ai-processing-sub" style={{ color: '#C9DDD2', fontSize: '0.85rem' }}>
              आपकी आवाज़ और फोटो से स्मार्ट कैटलॉग तैयार किया जा रहा है
            </p>
          </div>

          {/* Live Progress Indicator */}
          <div style={{ marginBottom: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#C9DDD2', marginBottom: '6px', fontWeight: 600 }}>
              <span>प्रगति (Progress)</span>
              <span>{aiProgress}%</span>
            </div>
            <div className="ai-overall-progress-bar" style={{ height: '8px', background: 'rgba(255, 255, 255, 0.2)', borderRadius: '4px', overflow: 'hidden' }}>
              <div className="ai-progress-fill" style={{ width: `${aiProgress}%`, height: '100%', background: '#C59B45', transition: 'width 0.4s ease' }} />
            </div>
          </div>

          {/* 4 Friendly Messages Matching Prompt Specification */}
          <div className="ai-stages-list" style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
            {aiStages.map((stage) => {
              const isDone = stage.status === 'completed';
              const isInProgress = stage.status === 'in-progress';
              const isFailed = stage.status === 'failed';

              return (
                <div
                  key={stage.id}
                  className={`ai-stage-item ${isDone ? 'completed' : isInProgress ? 'in-progress' : isFailed ? 'failed' : ''}`}
                >
                  <div className="stage-icon-box">
                    {isDone ? (
                      <Check size={18} strokeWidth={3} />
                    ) : isInProgress ? (
                      <Sparkles size={18} className="animate-spin" />
                    ) : isFailed ? (
                      <AlertCircle size={18} color="#FFFFFF" />
                    ) : (
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'rgba(255, 255, 255, 0.4)' }} />
                    )}
                  </div>
                  <div className="stage-text-wrap" style={{ flex: 1 }}>
                    <div className="stage-title" style={{ color: '#FFFFFF', fontWeight: 700, fontSize: '0.95rem' }}>{stage.nameHi}</div>
                    <div className="stage-desc" style={{ color: '#A6D0BC', fontSize: '0.78rem' }}>{stage.name}</div>
                  </div>
                  {isDone && (
                    <span style={{ fontSize: '0.72rem', color: '#10B981', fontWeight: 700 }}>सफल ✓</span>
                  )}
                  {isFailed && (
                    <span style={{ fontSize: '0.72rem', color: '#F87171', fontWeight: 700 }}>त्रुटि ✗</span>
                  )}
                </div>
              );
            })}
          </div>

          {aiError ? (
            <div className="ai-processing-error-box" role="alert">
              <div className="ai-error-header">
                <AlertCircle size={20} color="#BA1A1A" />
                <span className="ai-error-title">प्रसंस्करण में समस्या आई</span>
              </div>
              <p className="ai-error-message">{aiError}</p>
              <button
                type="button"
                className="ai-retry-btn"
                onClick={retryAiProcessing}
              >
                <RefreshCw size={16} />
                <span>पुनः प्रयास करें (Retry)</span>
              </button>
            </div>
          ) : (
            <div style={{ textAlign: 'center', fontSize: '0.75rem', color: '#A6D0BC', marginTop: '12px' }}>
              NLP & Voice (M) • Vision Enhancement (R) • Smart Pricing (S)
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          CHECKPOINT 6: CATALOGUE REVIEW & SAVE DRAFT / PUBLISH
          ========================================================================= */}
      {currentStep === 4 && generatedProduct && (
        <div>
          <div style={{ marginBottom: '16px' }}>
            <h2 className="wizard-title">{t('step4Catalog')}</h2>
            <p className="wizard-sub">तैयार विवरण जांचें, सुधार करें और प्रकाशित करें</p>
          </div>

          <div className="catalog-display-card">
            {/* Before vs After Comparison */}
            <div className="comparison-toggle-bar">
              <button
                className={`toggle-btn ${viewEnhanced ? 'active' : ''}`}
                onClick={() => setViewEnhanced(true)}
              >
                <Sparkles size={14} color="#EA580C" />
                <span>AI स्टूडियो लाइटिंग फोटो</span>
              </button>
              <button
                className={`toggle-btn ${!viewEnhanced ? 'active' : ''}`}
                onClick={() => setViewEnhanced(false)}
              >
                <ImageIcon size={14} />
                <span>मूल फोटो (Original)</span>
              </button>
            </div>

            <div className="product-img-wrapper" style={{ height: '240px' }}>
              <img
                src={viewEnhanced ? generatedProduct.enhanced_image_url : generatedProduct.image_url}
                alt={generatedProduct.title}
                className="product-img"
              />
              <span className="badge-ai-enhanced">
                <Sparkles size={12} />
                <span>{viewEnhanced ? 'AI Studio Enhanced' : 'Raw Capture'}</span>
              </span>
              <span className="badge-category">{generatedProduct.category}</span>
            </div>

            {generatedProduct.quality_analysis && (
              <div className="image-quality-summary" role="status">
                <strong>Photo check</strong>
                <span>{generatedProduct.quality_analysis.product_visibility === 'good' ? 'Product visibility looks good.' : 'Review the original photo before publishing.'}</span>
                {(generatedProduct.enhancements_applied || []).slice(0, 3).map((item) => <span key={item}>✓ {item}</span>)}
              </div>
            )}

            <div className="catalog-body">
              <h3 className="catalog-title">{generatedProduct.title}</h3>
              {generatedProduct.description_hindi && (
                <p className="catalog-hindi-title">{generatedProduct.description_hindi}</p>
              )}
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '14px' }}>
                {generatedProduct.description_english}
              </p>

              {/* Specs */}
              <div className="spec-pills-row">
                <span className="spec-pill">
                  <Layers size={13} color="#EA580C" />
                  <span>{generatedProduct.material}</span>
                </span>
                <span className="spec-pill">
                  <Ruler size={13} color="#EA580C" />
                  <span>{generatedProduct.dimensions || '30cm x 30cm'}</span>
                </span>
                <span className="spec-pill">
                  <Clock size={13} color="#EA580C" />
                  <span>{generatedProduct.production_time || '3 days'}</span>
                </span>
              </div>

              {/* Tags */}
              {generatedProduct.tags && generatedProduct.tags.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
                  {generatedProduct.tags.map((tag, i) => (
                    <span
                      key={i}
                      style={{ background: '#F1F5F9', color: '#475569', padding: '3px 8px', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 600 }}
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Story */}
              <div className="catalog-story-box">
                <div className="story-heading">
                  <Heart size={14} color="#D97706" />
                  <span>कारीगर की विरासत कथा ({generatedProduct.narrative_type || 'Cultural Heritage'})</span>
                </div>
                <p className="story-text">"{generatedProduct.story}"</p>
              </div>

              {/* Field Provenance Display */}
              {generatedProduct.field_provenance && (
                <div style={{ marginBottom: '16px', padding: '12px', background: 'var(--vk-surface)', borderRadius: '12px', border: '1px solid var(--vk-hairline)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--vk-ink)' }}>क्षेत्र स्रोत और आत्मविश्वास</span>
                    <button
                      onClick={() => setShowProvenance(!showProvenance)}
                      style={{ fontSize: '0.7rem', color: 'var(--vk-green)', background: 'none', border: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      {showProvenance ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span>{showProvenance ? 'छिपाएं' : 'विवरण देखें'}</span>
                    </button>
                  </div>
                  {showProvenance && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '8px' }}>
                      {Object.entries(generatedProduct.field_provenance).map(([field, prov]) => (
                        <div key={field} style={{ background: '#FFFFFF', border: '1px solid var(--vk-hairline)', borderRadius: '8px', padding: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--vk-ink-soft)', textTransform: 'uppercase' }}>{FIELD_LABELS[field] || field}</span>
                          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--vk-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {generatedProduct[field] || '—'}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.6rem' }}>
                            <span style={{
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontWeight: 700,
                              background: prov.confidence > 0.7 ? 'var(--vk-green-wash)' : prov.confidence > 0.4 ? 'var(--vk-gold-wash)' : '#FEF2F2',
                              color: prov.confidence > 0.7 ? 'var(--vk-green)' : prov.confidence > 0.4 ? 'var(--vk-gold)' : '#DC2626'
                            }}>
                              {prov.source}
                            </span>
                            <span style={{ color: 'var(--vk-ink-soft)' }}>
                              {Math.round((prov.confidence || 0) * 100)}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Pricing Input */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '10px' }}>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  सामग्री लागत (₹)
                  <input type="number" min="0" value={rawMaterialCost} onChange={(e) => setRawMaterialCost(e.target.value)} style={{ width: '100%', padding: '8px', marginTop: '4px', border: '1px solid var(--border-light)', borderRadius: '8px' }} />
                </label>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  श्रम घंटे
                  <input type="number" min="0" value={laborHours} onChange={(e) => setLaborHours(e.target.value)} style={{ width: '100%', padding: '8px', marginTop: '4px', border: '1px solid var(--border-light)', borderRadius: '8px' }} />
                </label>
              </div>
              {/* Explainable price range */}
              {generatedProduct.ai_mode?.is_simulated && (
                <div style={{ fontSize: '0.72rem', color: '#92400E', background: '#FEF3C7', padding: '7px 10px', borderRadius: '8px', marginBottom: '8px' }}>
                  यह डेमो मोड का अनुमान है, प्रशिक्षित ML prediction नहीं।
                </div>
              )}
              <label style={{ display: 'block', marginBottom: '10px', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                आपका अंतिम विक्रय मूल्य (₹ प्रति इकाई)
                <input
                  type="number"
                  min="0"
                  placeholder="सुझाई गई सीमा में या अपनी पसंद का मूल्य"
                  value={finalPrice}
                  onChange={(e) => {
                    setFinalPrice(e.target.value);
                    setGeneratedProduct((prev) => ({ ...prev, final_price: e.target.value ? Number(e.target.value) : null }));
                  }}
                  style={{ width: '100%', padding: '9px 10px', marginTop: '4px', border: '1px solid var(--border-light)', borderRadius: '8px' }}
                />
              </label>
              <div className="pricing-highlight-box">
                <div>
                  <div className="pricing-title">अनुमानित उचित दर</div>
                  <div style={{ fontSize: '0.72rem', color: '#065F46' }}>
                    {generatedProduct.confidence === 'demo' ? 'डेमो संदर्भ + लागत आधारित अनुमान' : 'लागत आधारित अनुमान'}
                  </div>
                </div>
                <div className="pricing-range">
                  ₹{generatedProduct.suggested_price_min} - ₹{generatedProduct.suggested_price_max}
                </div>
              </div>

              {/* Pricing Breakdown with Source Labels */}
              {generatedProduct.breakdown && (
                <div style={{ marginBottom: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--vk-ink)' }}>मूल्य विवरण (पारदर्शी लागत-प्लस)</span>
                    <button
                      onClick={() => setShowPricingBreakdown(!showPricingBreakdown)}
                      style={{ fontSize: '0.7rem', color: 'var(--vk-green)', background: 'none', border: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}
                    >
                      {showPricingBreakdown ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span>{showPricingBreakdown ? 'छिपाएं' : 'विवरण देखें'}</span>
                    </button>
                  </div>
                  {showPricingBreakdown && (
                    <div style={{ background: '#F8FAFC', borderRadius: '12px', padding: '16px', border: '1px solid var(--vk-hairline)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', fontSize: '0.75rem' }}>
                        <div style={{ fontWeight: 700, color: 'var(--vk-ink)' }}>घटक</div>
                        <div style={{ fontWeight: 700, color: 'var(--vk-ink)', textAlign: 'right' }}>राशि (₹)</div>
                        <div style={{ fontWeight: 700, color: 'var(--vk-ink)' }}>स्रोत</div>

                        <div style={{ color: 'var(--vk-ink-soft)' }}>कच्ची सामग्री</div>
                        <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--vk-ink)' }}>
                          {generatedProduct.breakdown.raw_material_cost || rawMaterialCost}
                        </div>
                        <div style={{
                          fontSize: '0.65rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: 'var(--vk-green-wash)',
                          color: 'var(--vk-green)',
                          fontWeight: 700,
                          display: 'inline-block',
                          width: 'fit-content'
                        }}>
                          artisan_provided
                        </div>

                        <div style={{ color: 'var(--vk-ink-soft)' }}>श्रम लागत</div>
                        <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--vk-ink)' }}>
                          {generatedProduct.breakdown.labor_cost || '—'}
                        </div>
                        <div style={{
                          fontSize: '0.65rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: 'var(--vk-gold-wash)',
                          color: 'var(--vk-gold)',
                          fontWeight: 700,
                          display: 'inline-block',
                          width: 'fit-content'
                        }}>
                          artisan_provided
                        </div>

                        <div style={{ color: 'var(--vk-ink-soft)' }}>ओवरहेड (15%)</div>
                        <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--vk-ink)' }}>
                          {generatedProduct.breakdown.overhead || '—'}
                        </div>
                        <div style={{
                          fontSize: '0.65rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#E0E7FF',
                          color: '#3730A3',
                          fontWeight: 700,
                          display: 'inline-block',
                          width: 'fit-content'
                        }}>
                          estimated_15%_of_prime_cost
                        </div>

                        <div style={{ color: 'var(--vk-ink-soft)' }}>पैकेजिंग</div>
                        <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--vk-ink)' }}>
                          {generatedProduct.breakdown.packaging || '—'}
                        </div>
                        <div style={{
                          fontSize: '0.65rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#E0E7FF',
                          color: '#3730A3',
                          fontWeight: 700,
                          display: 'inline-block',
                          width: 'fit-content'
                        }}>
                          estimated_5%_of_prime_cost
                        </div>

                        <div style={{ color: 'var(--vk-ink-soft)' }}>परिवहन</div>
                        <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--vk-ink)' }}>
                          {generatedProduct.breakdown.transport || '—'}
                        </div>
                        <div style={{
                          fontSize: '0.65rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#E0E7FF',
                          color: '#3730A3',
                          fontWeight: 700,
                          display: 'inline-block',
                          width: 'fit-content'
                        }}>
                          estimated_3%_of_prime_cost
                        </div>

                        <div style={{ color: 'var(--vk-ink-soft)', borderTop: '1px solid var(--vk-hairline)', paddingTop: '8px' }}>मार्केट बेंचमार्क</div>
                        <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--vk-ink)', borderTop: '1px solid var(--vk-hairline)', paddingTop: '8px' }}>
                          {generatedProduct.breakdown.market_benchmark_min || '—'} - {generatedProduct.breakdown.market_benchmark_max || '—'}
                        </div>
                        <div style={{
                          fontSize: '0.65rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: '#F3E8FF',
                          color: '#7C3AED',
                          fontWeight: 700,
                          display: 'inline-block',
                          width: 'fit-content',
                          borderTop: '1px solid var(--vk-hairline)',
                          paddingTop: '8px'
                        }}>
                          category_benchmark
                        </div>

                        <div style={{ fontWeight: 700, color: 'var(--vk-ink)', borderTop: '2px solid var(--vk-green)', paddingTop: '8px' }}>प्राइम कॉस्ट</div>
                        <div style={{ textAlign: 'right', fontWeight: 700, color: 'var(--vk-ink)', borderTop: '2px solid var(--vk-green)', paddingTop: '8px' }}>
                          {generatedProduct.breakdown.prime_cost || '—'}
                        </div>
                        <div style={{ borderTop: '2px solid var(--vk-green)', paddingTop: '8px' }} />

                        <div style={{ fontWeight: 700, color: 'var(--vk-ink)' }}>कुल लागत</div>
                        <div style={{ textAlign: 'right', fontWeight: 700, color: 'var(--vk-ink)' }}>
                          {generatedProduct.breakdown.total_cost || '—'}
                        </div>
                        <div />

                        <div style={{ fontWeight: 700, color: 'var(--vk-green)' }}>सुझाई गई न्यूनतम दर</div>
                        <div style={{ textAlign: 'right', fontWeight: 700, color: 'var(--vk-green)' }}>
                          {generatedProduct.suggested_price_min}
                        </div>
                        <div />

                        <div style={{ fontWeight: 700, color: 'var(--vk-green)' }}>सुझाई गई अधिकतम दर</div>
                        <div style={{ textAlign: 'right', fontWeight: 700, color: 'var(--vk-green)' }}>
                          {generatedProduct.suggested_price_max}
                        </div>
                        <div />
                      </div>
                      <div style={{ marginTop: '12px', fontSize: '0.72rem', color: '#475569', lineHeight: '1.5' }}>
                        <strong>व्याख्या:</strong> {generatedProduct.reason || generatedProduct.recommendation || 'लागत-प्लस मूल्य निर्धारण पारदर्शी कारीगर दर सुनिश्चित करता है।'}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons: Publish, Save Draft, Edit */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <button
                  className="btn-primary-large"
                  onClick={handlePublish}
                >
                  <Check size={20} strokeWidth={2.8} />
                  <span>प्रकाशित करें (Publish to Marketplace)</span>
                </button>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    className="btn-secondary-large"
                    onClick={handleSaveDraft}
                  >
                    <Save size={16} />
                    <span>बाद के लिए सहेजें (Save for Later)</span>
                  </button>

                  <button
                    className="btn-secondary-large"
                    onClick={() => setIsEditModalOpen(true)}
                  >
                    <Edit3 size={16} />
                    <span>सुधार करें (Edit)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          CHECKPOINT 6 / PUBLISHED OR SAVED CATALOGUE
          ========================================================================= */}
      {currentStep === 5 && (
        <div style={{ textAlign: 'center', padding: '36px 16px' }}>
          <div
            style={{
              width: '80px',
              height: '80px',
              borderRadius: '50%',
              background: lastAction === 'publish' ? 'linear-gradient(135deg, #10B981 0%, #059669 100%)' : 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 10px 25px rgba(16, 185, 129, 0.35)',
              marginBottom: '20px'
            }}
          >
            <Check size={42} strokeWidth={3} />
          </div>

          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-main)', marginBottom: '8px' }}>
            {lastAction === 'publish' ? 'बधाई हो! शिल्प प्रकाशित हो गया' : 'कैटलॉग सुरक्षित रूप से सहेजा गया'}
          </h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: '1.5', maxWidth: '340px', margin: '0 auto 28px auto' }}>
            {lastAction === 'publish'
              ? 'आपका शिल्प अब बाज़ार में लाइव है और खरीदार थोक ऑर्डर भेज सकते हैं।'
              : 'यह कैटलॉग अभी निजी है। आप इसे "मेरे शिल्प" में देखकर बाद में प्रकाशित कर सकते हैं।'}
          </p>

          <button
            className="btn-primary-large"
            onClick={() => { refreshData(); navigateTo('my-products'); }}
          >
            <span>मेरे शिल्पों में देखें (My Crafts)</span>
            <ArrowRight size={20} />
          </button>

          <button
            className="btn-secondary-large"
            onClick={() => {
              // Reset speech recognition for the new session so it's not stale
              if (speechRecognitionRef.current) {
                try { speechRecognitionRef.current.stop(); } catch (_) {}
                speechRecognitionRef.current = null;
              }
              setIsRecording(false);
              setCurrentStep(1);
              setPhotoUrl('');
              setSelectedFile(null);
              setTranscript('');
              setTextFallback('');
              setGeneratedProduct(null);
            }}
          >
            <span>+ एक और नया शिल्प जोड़ें</span>
          </button>
        </div>
      )}

      {/* Edit Catalogue Modal */}
      {isEditModalOpen && (
        <div className="modal-backdrop" onClick={() => setIsEditModalOpen(false)}>
          <div className="modal-content-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-row">
              <h3 className="modal-title">कैटलॉग में सुधार करें</h3>
              <button className="modal-close-btn" onClick={() => setIsEditModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                  शिल्प का नाम (Title)
                </label>
                <input
                  type="text"
                  value={editFormData.title || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, title: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-light)' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                  हिन्दी विवरण
                </label>
                <textarea
                  rows={2}
                  value={editFormData.description_hindi || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, description_hindi: e.target.value })}
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-light)' }}
                />
              </div>

              <div className="catalogue-edit-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                    सामग्री (Material)
                  </label>
                  <input
                    type="text"
                    value={editFormData.material || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, material: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-light)' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                    माप (Dimensions)
                  </label>
                  <input
                    type="text"
                    value={editFormData.dimensions || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, dimensions: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-light)' }}
                  />
                </div>
              </div>

              <div className="catalogue-edit-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                    न्यूनतम मूल्य (₹ Min)
                  </label>
                  <input
                    type="number"
                    value={editFormData.suggested_price_min || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, suggested_price_min: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-light)' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '4px', display: 'block' }}>
                    अधिकतम मूल्य (₹ Max)
                  </label>
                  <input
                    type="number"
                    value={editFormData.suggested_price_max || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, suggested_price_max: e.target.value })}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', border: '1.5px solid var(--border-light)' }}
                  />
                </div>
              </div>

              <button
                className="btn-primary-large"
                onClick={handleSaveEditModal}
                style={{ marginTop: '10px' }}
              >
                <span>बदलाव सहेजें</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
