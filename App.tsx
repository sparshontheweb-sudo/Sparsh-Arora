import React, { useState, useCallback, useEffect, useRef } from 'react';
import { UploadArea } from './components/UploadArea';
import { ColorPalette } from './components/ColorPalette';
import { Spinner } from './components/Spinner';
import { ComparisonSlider } from './components/ComparisonSlider';
import { LiveSession } from './components/LiveSession';
import { FabricImage, AppState, GeneratedResult, AppMode, ImageSize, AspectRatio, ChatMessage, Point } from './types';
import * as GeminiService from './services/geminiService';
import { 
    Wand2, Download, AlertCircle, RefreshCw, Palette, Layers, Sparkles, Pencil, 
    Image as ImageIcon, Key, LayoutGrid, Video, FileSearch, MessageSquare, 
    Mic, Volume2, Search, MapPin, BrainCircuit, Play, Pause, ExternalLink,
    Save, FolderOpen, ScanLine, Crosshair, Scissors
} from 'lucide-react';

// API Key Selection Helper for 'generate' mode & video (Gemini 3 Pro / Veo requirement)
const checkApiKey = async (): Promise<boolean> => {
  if (typeof (window as any).aistudio !== 'undefined') {
    return await (window as any).aistudio.hasSelectedApiKey();
  }
  return true; 
};

const requestApiKey = async (): Promise<void> => {
   if (typeof (window as any).aistudio !== 'undefined') {
      await (window as any).aistudio.openSelectKey();
   }
};

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>('recolor');
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  
  // Inputs with Persistence
  const [mediaFile, setMediaFile] = useState<FabricImage | null>(null);
  const [targetColor, setTargetColor] = useState<string>(() => localStorage.getItem('cf_targetColor') || '#0F4C81');
  
  // Feature Toggles with Persistence
  const [preserveTexture, setPreserveTexture] = useState<boolean>(() => {
    const saved = localStorage.getItem('cf_preserveTexture');
    return saved !== null ? saved === 'true' : true;
  });
  const [generateVariations, setGenerateVariations] = useState<boolean>(() => localStorage.getItem('cf_generateVariations') === 'true');
  const [refineEdges, setRefineEdges] = useState<boolean>(() => localStorage.getItem('cf_refineEdges') === 'true');
  const [keepStitching, setKeepStitching] = useState<boolean>(() => localStorage.getItem('cf_keepStitching') === 'true');

  const [smartPickMode, setSmartPickMode] = useState<boolean>(false);
  const [pickPoint, setPickPoint] = useState<Point | null>(null);
  const [recolorInstructions, setRecolorInstructions] = useState<string>('');
  const [textPrompt, setTextPrompt] = useState<string>('');
  
  // Settings
  const [imageSize, setImageSize] = useState<ImageSize>('1K');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('1:1');
  const [videoAspectRatio, setVideoAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [downloadQuality, setDownloadQuality] = useState<'Original' | '1K' | '2K' | '4K'>('Original');
  
  // Chat Settings
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [useSearch, setUseSearch] = useState(false);
  const [useMaps, setUseMaps] = useState(false);
  const [useThinking, setUseThinking] = useState(false);
  const [isLiveSessionOpen, setIsLiveSessionOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [result, setResult] = useState<GeneratedResult | null>(null);
  const [selectedResultIndex, setSelectedResultIndex] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [needsApiKey, setNeedsApiKey] = useState<boolean>(false);

  // Persistence Effects
  useEffect(() => localStorage.setItem('cf_targetColor', targetColor), [targetColor]);
  useEffect(() => localStorage.setItem('cf_preserveTexture', String(preserveTexture)), [preserveTexture]);
  useEffect(() => localStorage.setItem('cf_generateVariations', String(generateVariations)), [generateVariations]);
  useEffect(() => localStorage.setItem('cf_refineEdges', String(refineEdges)), [refineEdges]);
  useEffect(() => localStorage.setItem('cf_keepStitching', String(keepStitching)), [keepStitching]);

  // Check API key availability when switching to advanced modes
  useEffect(() => {
    if (['generate-image', 'generate-video'].includes(mode)) {
      checkApiKey().then(hasKey => setNeedsApiKey(!hasKey));
    } else {
      setNeedsApiKey(false);
    }
  }, [mode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  const handleFileSelected = useCallback(async (file: File) => {
    setResult(null);
    setSelectedResultIndex(0);
    setError(null);
    setAppState(AppState.IDLE);
    setRecolorInstructions('');
    setPickPoint(null);
    setSmartPickMode(false);

    // Validate file type
    // We now accept HEIC directly without conversion to avoid browser crashes
    if (!file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.heic')) {
        setError("Please upload an image file (JPEG, PNG, HEIC).");
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (!result) {
        setError("Failed to read file.");
        return;
      }

      // Robust Data URL parsing
      const commaIndex = result.indexOf(',');
      if (commaIndex !== -1) {
          const meta = result.substring(0, commaIndex);
          const base64 = result.substring(commaIndex + 1);
          
          if (meta.includes(';base64')) {
              let mimeType = file.type;
              const mimeMatch = meta.match(/^data:(.+);base64$/);
              if (mimeMatch) {
                  mimeType = mimeMatch[1];
              }
              
              // Ensure HEIC mime type is correctly identified if browser missed it
              if (file.name.toLowerCase().endsWith('.heic') && !mimeType.includes('heic')) {
                  mimeType = 'image/heic';
              }

              setMediaFile({
                file,
                previewUrl: result, // This might not render in non-Safari browsers, handled in UploadArea
                mimeType: mimeType,
                base64: base64
              });
              return;
          }
      }
      
      setError("Failed to process file format.");
    };
    reader.onerror = () => setError("Error reading file.");
    reader.readAsDataURL(file);
  }, []);

  const handleModeChange = (newMode: AppMode) => {
      setMode(newMode);
      setResult(null);
      setAppState(AppState.IDLE);
      setRecolorInstructions('');
      setTextPrompt('');
      setError(null);
      setMediaFile(null);
      setPickPoint(null);
  };

  const playAudio = async (base64Audio: string) => {
    try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({sampleRate: 24000});
        const binary = atob(base64Audio);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        
        const int16Data = new Int16Array(bytes.buffer);
        const float32Data = new Float32Array(int16Data.length);
        for(let i=0; i<int16Data.length; i++) float32Data[i] = int16Data[i] / 32768.0;
        
        const buffer = audioCtx.createBuffer(1, float32Data.length, 24000);
        buffer.getChannelData(0).set(float32Data);
        
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.connect(audioCtx.destination);
        source.start();
    } catch (e) {
        console.error("Audio playback failed", e);
    }
  };

  const handleAction = async () => {
    setAppState(AppState.GENERATING);
    setError(null);
    setSelectedResultIndex(0);

    try {
      if (mode === 'recolor') {
        if (!mediaFile) return;
        const count = generateVariations ? 4 : 1;
        const urls = await GeminiService.recolorFabricImage(
            mediaFile.base64, 
            mediaFile.mimeType, 
            targetColor, 
            preserveTexture, 
            count, 
            recolorInstructions, 
            refineEdges,
            pickPoint,
            keepStitching
        );
        setResult({ imageUrls: urls, colorName: `Recolored (${targetColor})` });
      } 
      else if (mode === 'edit') {
        if (!mediaFile || !textPrompt.trim()) return;
        const urls = await GeminiService.editFabricImage(mediaFile.base64, mediaFile.mimeType, textPrompt);
        setResult({ imageUrls: urls, colorName: 'Edited Image' });
      } 
      else if (mode === 'generate-image') {
        if (!textPrompt.trim()) return;
        if (await checkApiKey() === false) { setNeedsApiKey(true); setAppState(AppState.IDLE); return; }
        const urls = await GeminiService.generateFabricImage(textPrompt, imageSize, aspectRatio);
        setResult({ imageUrls: urls, colorName: 'Generated Image' });
      } 
      else if (mode === 'generate-video') {
         if (!textPrompt.trim() && !mediaFile) return;
         if (await checkApiKey() === false) { setNeedsApiKey(true); setAppState(AppState.IDLE); return; }
         const videoUrl = await GeminiService.generateVideo(
             textPrompt || "Animate this image", 
             videoAspectRatio, 
             mediaFile ? { base64: mediaFile.base64, mimeType: mediaFile.mimeType } : undefined
         );
         setResult({ videoUrl, colorName: 'Generated Video' });
      }
      else if (mode === 'analyze') {
          if (!mediaFile) return;
          const text = await GeminiService.analyzeMedia(mediaFile.base64, mediaFile.mimeType, textPrompt);
          setResult({ textContent: text, colorName: 'Analysis' });
      }
      else if (mode === 'chat') {
          if (!textPrompt.trim()) return;
          const newHistory = [...chatHistory, { role: 'user', text: textPrompt } as ChatMessage];
          setChatHistory(newHistory);
          setTextPrompt('');
          
          const response = await GeminiService.chatWithGemini(
              newHistory[newHistory.length - 1].text, 
              chatHistory.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
              { useSearch, useMaps, useThinking }
          );
          
          setChatHistory([...newHistory, { role: 'model', text: response.text || "No response", links: response.links }]);
          setAppState(AppState.SUCCESS);
          return;
      }

      setAppState(AppState.SUCCESS);
    } catch (err: any) {
      console.error(err);
      if (err.message && err.message.includes("Requested entity was not found")) {
         setNeedsApiKey(true);
         setError("API Key invalid or not found. Please select a key.");
      } else {
         setError("Operation failed. Please try again.");
      }
      setAppState(AppState.ERROR);
    }
  };

  const handleTranscribe = async () => {
      alert("Microphone transcription requires a recording UI. Use the 'Live Chat' for real-time voice interaction.");
  };

  const handleTTS = async (text: string) => {
      try {
          const audioBase64 = await GeminiService.generateSpeech(text);
          await playAudio(audioBase64);
      } catch (e) {
          console.error("TTS failed", e);
      }
  };

  const resizeImage = (url: string, quality: string): Promise<Blob> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            let targetWidth = img.width;
            let targetHeight = img.height;

            if (quality !== 'Original') {
                const maxDim = quality === '1K' ? 1024 : quality === '2K' ? 2048 : 4096;
                const ratio = img.width / img.height;
                if (img.width > img.height) {
                    targetWidth = maxDim;
                    targetHeight = Math.round(maxDim / ratio);
                } else {
                    targetHeight = maxDim;
                    targetWidth = Math.round(maxDim * ratio);
                }
            }

            const canvas = document.createElement('canvas');
            canvas.width = targetWidth;
            canvas.height = targetHeight;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error("Canvas context failed"));
                return;
            }

            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

            canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error("Blob creation failed"));
            }, 'image/png', 1.0);
        };
        img.onerror = (e) => reject(e);
        img.src = url;
    });
  };

  const handleDownload = async () => {
    if (!result) return;
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `chromafabric-${mode}-${timestamp}-${downloadQuality}`;

    try {
        if (result.videoUrl) {
            const a = document.createElement('a');
            a.href = result.videoUrl;
            a.download = `${filename}.mp4`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        } else if (result.imageUrls && result.imageUrls[selectedResultIndex]) {
            const url = result.imageUrls[selectedResultIndex];
            
            const blob = await resizeImage(url, downloadQuality);
            const blobUrl = window.URL.createObjectURL(blob);
            
            const a = document.createElement('a');
            a.href = blobUrl;
            a.download = `${filename}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(blobUrl);
        }
    } catch (error) {
        console.error("Download failed:", error);
        if (result.videoUrl) window.open(result.videoUrl, '_blank');
        else if (result.imageUrls) window.open(result.imageUrls[selectedResultIndex], '_blank');
    }
  };

  const handleSaveChat = () => {
    try {
      localStorage.setItem('chromafabric_chat_history', JSON.stringify(chatHistory));
      alert('Chat history saved successfully!');
    } catch (e) {
      console.error('Failed to save chat', e);
      alert('Failed to save chat history.');
    }
  };

  const handleLoadChat = () => {
    try {
      const saved = localStorage.getItem('chromafabric_chat_history');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setChatHistory(parsed);
          alert('Chat history loaded successfully!');
        } else {
            alert('Invalid chat history format.');
        }
      } else {
        alert('No saved chat history found.');
      }
    } catch (e) {
      console.error('Failed to load chat', e);
      alert('Failed to load chat history.');
    }
  };

  const handleApiKeySelect = async () => {
      await requestApiKey();
      setNeedsApiKey(false);
  };

  const toggleSmartPick = () => {
     setSmartPickMode(!smartPickMode);
     if (smartPickMode) setPickPoint(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12 font-sans">
      {isLiveSessionOpen && <LiveSession onClose={() => setIsLiveSessionOpen(false)} />}

      {/* Header */}
      <header className="bg-white shadow-sm border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
              <Palette className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-violet-600">
              ChromaFabric
            </h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-1 rounded">Gemini Powered</span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        
        {/* Navigation Tabs */}
        <div className="mb-8 overflow-x-auto pb-2 scrollbar-hide">
            <div className="bg-white p-1.5 rounded-xl shadow-sm border border-slate-200 inline-flex min-w-max gap-1">
                {[
                    { id: 'recolor', icon: Palette, label: 'Recolor' },
                    { id: 'edit', icon: Pencil, label: 'Edit' },
                    { id: 'generate-image', icon: ImageIcon, label: 'Gen Image' },
                    { id: 'generate-video', icon: Video, label: 'Gen Video' },
                    { id: 'analyze', icon: FileSearch, label: 'Analyze' },
                    { id: 'chat', icon: MessageSquare, label: 'Chat' },
                ].map((item) => (
                    <button
                        key={item.id}
                        onClick={() => handleModeChange(item.id as AppMode)}
                        className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${mode === item.id ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-600 hover:bg-slate-50'}`}
                    >
                        <item.icon className="w-4 h-4" /> {item.label}
                    </button>
                ))}
            </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Column: Controls */}
          <div className="lg:col-span-5 space-y-6">
            
            {/* --- Mode: Recolor --- */}
            {mode === 'recolor' && (
                <>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold text-slate-800">1. Upload & Select</h2>
                            {mediaFile && (
                                <button 
                                    onClick={toggleSmartPick} 
                                    className={`text-xs flex items-center gap-1 px-2 py-1 rounded-lg border transition-all ${smartPickMode ? 'bg-indigo-100 border-indigo-500 text-indigo-700 font-bold' : 'bg-white border-slate-200 text-slate-600'}`}
                                >
                                    <Crosshair className="w-3.5 h-3.5" /> Smart Picker {smartPickMode ? 'ON' : 'OFF'}
                                </button>
                            )}
                        </div>
                        <UploadArea 
                            onImageSelected={handleFileSelected} 
                            selectedImagePreview={mediaFile?.previewUrl || null} 
                            isSmartPicking={smartPickMode}
                            onSmartPick={setPickPoint}
                            selectedPoint={pickPoint}
                        />
                        {pickPoint && (
                            <div className="mt-2 text-xs text-indigo-600 font-medium flex items-center justify-center gap-1">
                                <Crosshair className="w-3 h-3" /> Target Selected at {Math.round(pickPoint.x)}%, {Math.round(pickPoint.y)}%
                            </div>
                        )}
                    </div>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                        <h2 className="text-lg font-semibold mb-4 text-slate-800">2. Configuration</h2>
                        <ColorPalette selectedColor={targetColor} onColorSelect={setTargetColor} />
                        <div className="mt-4">
                            <label className="block text-sm font-medium text-slate-700 mb-1">Specific Instructions</label>
                            <textarea 
                                value={recolorInstructions} onChange={(e) => setRecolorInstructions(e.target.value)}
                                placeholder="E.g., Only change the flowers..."
                                className="w-full p-3 rounded-xl border border-slate-200 focus:ring-1 focus:ring-indigo-500 outline-none text-sm bg-slate-50 resize-none h-20"
                            />
                        </div>
                        <div className="mt-6 pt-6 border-t border-slate-100 space-y-4">
                             <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-slate-700">Preserve Texture (Luminosity Map)</span>
                                <button onClick={() => setPreserveTexture(!preserveTexture)} className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${preserveTexture ? 'bg-indigo-600' : 'bg-slate-300'}`}>
                                    <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-200 ${preserveTexture ? 'translate-x-5' : 'translate-x-0'}`}></div>
                                </button>
                            </div>
                            <div className="flex items-center justify-between">
                                <div className="flex items-start gap-2">
                                    <Scissors className="w-5 h-5 text-slate-400 mt-0.5" />
                                    <div className="flex flex-col">
                                        <span className="text-sm font-medium text-slate-700">Contrast Stitching</span>
                                        <span className="text-xs text-slate-400">Preserve original thread color</span>
                                    </div>
                                </div>
                                <button onClick={() => setKeepStitching(!keepStitching)} className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${keepStitching ? 'bg-indigo-600' : 'bg-slate-300'}`}>
                                    <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-200 ${keepStitching ? 'translate-x-5' : 'translate-x-0'}`}></div>
                                </button>
                            </div>
                            <div className="flex items-center justify-between">
                                <div className="flex items-start gap-2">
                                    <ScanLine className="w-5 h-5 text-slate-400 mt-0.5" />
                                    <div className="flex flex-col">
                                        <span className="text-sm font-medium text-slate-700">Refine Edge Detection</span>
                                        <span className="text-xs text-slate-400">Alpha matting for complex edges</span>
                                    </div>
                                </div>
                                <button onClick={() => setRefineEdges(!refineEdges)} className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${refineEdges ? 'bg-indigo-600' : 'bg-slate-300'}`}>
                                    <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-200 ${refineEdges ? 'translate-x-5' : 'translate-x-0'}`}></div>
                                </button>
                            </div>
                             <div className="flex items-center justify-between">
                                <div className="flex items-start gap-2">
                                    <Layers className="w-5 h-5 text-slate-400 mt-0.5" />
                                    <div className="flex flex-col">
                                        <span className="text-sm font-medium text-slate-700">Generate Variations</span>
                                    </div>
                                </div>
                                <button onClick={() => setGenerateVariations(!generateVariations)} className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${generateVariations ? 'bg-indigo-600' : 'bg-slate-300'}`}>
                                    <div className={`bg-white w-4 h-4 rounded-full shadow-md transform duration-200 ${generateVariations ? 'translate-x-5' : 'translate-x-0'}`}></div>
                                </button>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* --- Mode: Edit --- */}
            {mode === 'edit' && (
                 <>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                        <h2 className="text-lg font-semibold mb-4 text-slate-800">1. Upload Image</h2>
                        <UploadArea onImageSelected={handleFileSelected} selectedImagePreview={mediaFile?.previewUrl || null} />
                    </div>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                        <h2 className="text-lg font-semibold mb-4 text-slate-800">2. Describe Edit</h2>
                        <textarea
                            value={textPrompt} onChange={(e) => setTextPrompt(e.target.value)}
                            placeholder="E.g., Add a retro filter..."
                            className="w-full h-32 p-4 rounded-xl border border-slate-200 focus:ring-1 focus:ring-indigo-500 outline-none resize-none bg-slate-50 text-sm"
                        />
                    </div>
                 </>
            )}

            {/* --- Mode: Generate Image --- */}
            {mode === 'generate-image' && (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                    <h2 className="text-lg font-semibold mb-4 text-slate-800">Image Details</h2>
                    <textarea
                        value={textPrompt} onChange={(e) => setTextPrompt(e.target.value)}
                        placeholder="E.g., A futuristic silk fabric with neon patterns..."
                        className="w-full h-32 p-4 rounded-xl border border-slate-200 focus:ring-1 focus:ring-indigo-500 outline-none resize-none bg-slate-50 text-sm mb-6"
                    />
                    
                    <div className="grid grid-cols-2 gap-4 mb-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Size</label>
                            <select value={imageSize} onChange={(e) => setImageSize(e.target.value as ImageSize)} className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm">
                                <option value="1K">1K</option>
                                <option value="2K">2K</option>
                                <option value="4K">4K</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Aspect Ratio</label>
                            <select value={aspectRatio} onChange={(e) => setAspectRatio(e.target.value as AspectRatio)} className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm">
                                <option value="1:1">1:1 (Square)</option>
                                <option value="4:3">4:3</option>
                                <option value="3:4">3:4</option>
                                <option value="16:9">16:9</option>
                                <option value="9:16">9:16</option>
                            </select>
                        </div>
                    </div>
                </div>
            )}

            {/* --- Mode: Generate Video --- */}
            {mode === 'generate-video' && (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                     <h2 className="text-lg font-semibold mb-4 text-slate-800">Video Config</h2>
                     <textarea
                        value={textPrompt} onChange={(e) => setTextPrompt(e.target.value)}
                        placeholder="Describe the video scene..."
                        className="w-full h-32 p-4 rounded-xl border border-slate-200 focus:ring-1 focus:ring-indigo-500 outline-none resize-none bg-slate-50 text-sm mb-6"
                    />
                    
                    <div className="mb-6">
                         <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Start Image (Optional)</label>
                         <UploadArea onImageSelected={handleFileSelected} selectedImagePreview={mediaFile?.previewUrl || null} />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Aspect Ratio</label>
                        <div className="flex gap-4">
                            <button onClick={() => setVideoAspectRatio('16:9')} className={`flex-1 py-2 rounded-lg border text-sm ${videoAspectRatio === '16:9' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'border-slate-200'}`}>16:9 (Landscape)</button>
                            <button onClick={() => setVideoAspectRatio('9:16')} className={`flex-1 py-2 rounded-lg border text-sm ${videoAspectRatio === '9:16' ? 'bg-indigo-50 border-indigo-500 text-indigo-700' : 'border-slate-200'}`}>9:16 (Portrait)</button>
                        </div>
                    </div>
                </div>
            )}

            {/* --- Mode: Analyze --- */}
            {mode === 'analyze' && (
                 <>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                        <h2 className="text-lg font-semibold mb-4 text-slate-800">Upload Media</h2>
                        <UploadArea onImageSelected={handleFileSelected} selectedImagePreview={mediaFile?.previewUrl || null} />
                    </div>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                        <h2 className="text-lg font-semibold mb-4 text-slate-800">Question</h2>
                        <textarea
                            value={textPrompt} onChange={(e) => setTextPrompt(e.target.value)}
                            placeholder="What would you like to know about this image or video?"
                            className="w-full h-24 p-4 rounded-xl border border-slate-200 focus:ring-1 focus:ring-indigo-500 outline-none resize-none bg-slate-50 text-sm"
                        />
                    </div>
                 </>
            )}

            {/* --- Mode: Chat --- */}
            {mode === 'chat' && (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                     <h2 className="text-lg font-semibold mb-4 text-slate-800">Gemini Tools</h2>
                     <div className="space-y-3">
                         <button onClick={() => setIsLiveSessionOpen(true)} className="w-full py-3 bg-gradient-to-r from-violet-600 to-indigo-600 text-white rounded-xl font-medium flex items-center justify-center gap-2 hover:opacity-90 transition-opacity">
                             <Mic className="w-5 h-5" /> Start Live Voice Session
                         </button>
                         <div className="grid grid-cols-3 gap-2">
                            <button onClick={() => setUseSearch(!useSearch)} className={`py-2 rounded-lg text-xs font-medium border flex flex-col items-center gap-1 ${useSearch ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-slate-50 border-slate-200'}`}>
                                <Search className="w-4 h-4" /> Search
                            </button>
                            <button onClick={() => setUseMaps(!useMaps)} className={`py-2 rounded-lg text-xs font-medium border flex flex-col items-center gap-1 ${useMaps ? 'bg-green-50 border-green-200 text-green-700' : 'bg-slate-50 border-slate-200'}`}>
                                <MapPin className="w-4 h-4" /> Maps
                            </button>
                            <button onClick={() => setUseThinking(!useThinking)} className={`py-2 rounded-lg text-xs font-medium border flex flex-col items-center gap-1 ${useThinking ? 'bg-purple-50 border-purple-200 text-purple-700' : 'bg-slate-50 border-slate-200'}`}>
                                <BrainCircuit className="w-4 h-4" /> Thinking
                            </button>
                         </div>
                         <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-100">
                             <button onClick={handleSaveChat} className="py-2 px-3 rounded-lg text-xs font-medium border bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700 flex items-center justify-center gap-1">
                                 <Save className="w-4 h-4" /> Save Chat
                             </button>
                             <button onClick={handleLoadChat} className="py-2 px-3 rounded-lg text-xs font-medium border bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700 flex items-center justify-center gap-1">
                                 <FolderOpen className="w-4 h-4" /> Load Chat
                             </button>
                         </div>
                     </div>
                </div>
            )}

            {/* API Key Warning */}
            {needsApiKey && (
                <div className="p-4 bg-amber-50 rounded-xl border border-amber-200">
                        <div className="flex items-start gap-3">
                        <Key className="w-5 h-5 text-amber-600 mt-0.5" />
                        <div>
                            <h3 className="text-sm font-semibold text-amber-800">API Key Required</h3>
                            <p className="text-xs text-amber-700 mt-1 mb-3">
                                This feature requires a paid API key.
                            </p>
                            <button onClick={handleApiKeySelect} className="text-sm bg-amber-600 text-white px-3 py-1.5 rounded-lg hover:bg-amber-700 transition-colors">
                                Select API Key
                            </button>
                        </div>
                        </div>
                </div>
            )}

            {/* Execute Button */}
            {mode !== 'chat' && (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
                    <button
                    onClick={handleAction}
                    disabled={appState === AppState.GENERATING || appState === AppState.UPLOADING || needsApiKey}
                    className={`w-full py-3.5 px-6 rounded-xl font-semibold text-white shadow-lg flex items-center justify-center gap-2 transition-all ${appState === AppState.GENERATING || appState === AppState.UPLOADING || needsApiKey ? 'bg-slate-300 cursor-not-allowed shadow-none' : 'bg-indigo-600 hover:bg-indigo-700'}`}
                    >
                    {appState === AppState.GENERATING ? <><Spinner /> <span>Processing...</span></> : appState === AppState.UPLOADING ? <><Spinner /> <span>Loading...</span></> : <><Wand2 className="w-5 h-5" /> <span>Execute</span></>}
                    </button>
                    {error && <div className="mt-4 p-4 bg-red-50 text-red-700 rounded-xl flex items-start gap-3 text-sm"><AlertCircle className="w-5 h-5 mt-0.5" /><p>{error}</p></div>}
                </div>
            )}

          </div>

          {/* Right Column: Result/Chat */}
          <div className="lg:col-span-7">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 min-h-[600px] flex flex-col h-full">
              
              {mode === 'chat' ? (
                  /* Chat Interface */
                  <div className="flex flex-col h-[600px]">
                      <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-2">
                          {chatHistory.length === 0 && (
                              <div className="text-center text-slate-400 mt-20">
                                  <MessageSquare className="w-12 h-12 mx-auto mb-2 opacity-50" />
                                  <p>Start a conversation with Gemini.</p>
                              </div>
                          )}
                          {chatHistory.map((msg, idx) => (
                              <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                  <div className={`max-w-[80%] rounded-2xl p-4 ${msg.role === 'user' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-800'}`}>
                                      <p className="whitespace-pre-wrap text-sm">{msg.text}</p>
                                      {msg.links && msg.links.length > 0 && (
                                          <div className="mt-2 pt-2 border-t border-black/10 text-xs">
                                              <p className="font-semibold mb-1">Sources:</p>
                                              {msg.links.map((link, i) => (
                                                  <a key={i} href={link.uri} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-blue-600 hover:underline mb-1">
                                                      <ExternalLink className="w-3 h-3" /> {link.title}
                                                  </a>
                                              ))}
                                          </div>
                                      )}
                                      {msg.role === 'model' && (
                                          <button onClick={() => handleTTS(msg.text)} className="mt-2 text-xs flex items-center gap-1 opacity-70 hover:opacity-100">
                                              <Volume2 className="w-3 h-3" /> Read Aloud
                                          </button>
                                      )}
                                  </div>
                              </div>
                          ))}
                          <div ref={chatEndRef} />
                      </div>
                      
                      <div className="flex gap-2">
                          <input 
                              type="text" 
                              value={textPrompt} 
                              onChange={e => setTextPrompt(e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && handleAction()}
                              placeholder="Type a message..."
                              className="flex-1 p-3 rounded-xl border border-slate-200 focus:ring-1 focus:ring-indigo-500 outline-none text-sm"
                          />
                          <button onClick={handleAction} disabled={appState === AppState.GENERATING} className="p-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:bg-slate-300">
                              {appState === AppState.GENERATING ? <Spinner /> : <Sparkles className="w-5 h-5" />}
                          </button>
                      </div>
                  </div>
              ) : (
                  /* Standard Result Display */
                  <>
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-semibold text-slate-800">Output</h2>
                        {result && (result.imageUrls || result.videoUrl) && (
                            <div className="flex items-center gap-2">
                                {!result.videoUrl && (
                                    <select
                                        value={downloadQuality}
                                        onChange={(e) => setDownloadQuality(e.target.value as any)}
                                        className="text-xs font-medium border-slate-200 rounded-lg py-1.5 px-2 bg-white shadow-sm focus:ring-indigo-500 border outline-none text-slate-600"
                                    >
                                        <option value="Original">Original</option>
                                        <option value="1K">1K (HD)</option>
                                        <option value="2K">2K (QHD)</option>
                                        <option value="4K">4K (UHD)</option>
                                    </select>
                                )}
                                <button onClick={handleDownload} className="text-sm font-medium text-indigo-600 hover:text-indigo-800 flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-indigo-50 transition-colors">
                                    <Download className="w-4 h-4" /> Download
                                </button>
                            </div>
                        )}
                    </div>

                    <div className="flex-1 flex items-center justify-center bg-slate-50 rounded-xl border border-slate-100 overflow-hidden relative">
                        {result ? (
                            <>
                                {result.videoUrl && (
                                    <video controls className="w-full h-full max-h-[600px] object-contain" src={result.videoUrl} />
                                )}
                                {result.textContent && (
                                    <div className="p-6 overflow-y-auto max-h-[600px] w-full text-left">
                                        <h3 className="font-bold text-slate-800 mb-2">Analysis Result</h3>
                                        <p className="text-slate-700 whitespace-pre-wrap">{result.textContent}</p>
                                    </div>
                                )}
                                {result.imageUrls && result.imageUrls[selectedResultIndex] && (
                                    mode === 'recolor' || mode === 'edit' ? (
                                        mediaFile ? <ComparisonSlider before={mediaFile.previewUrl} after={result.imageUrls[selectedResultIndex]} /> 
                                        : <img src={result.imageUrls[selectedResultIndex]} alt="Result" className="w-full h-full object-contain" />
                                    ) : (
                                        <img src={result.imageUrls[selectedResultIndex]} alt="Result" className="w-full h-full object-contain" />
                                    )
                                )}
                            </>
                        ) : (
                        <div className="text-center text-slate-400 p-8">
                            {appState === AppState.GENERATING || appState === AppState.UPLOADING ? (
                                <div className="space-y-4">
                                    <div className="w-16 h-16 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto"></div>
                                    <p className="animate-pulse">{appState === AppState.UPLOADING ? "Converting Media..." : "Generating content..."}</p>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center">
                                    <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                                        <Sparkles className="w-10 h-10 text-slate-300" />
                                    </div>
                                    <p className="text-lg font-medium text-slate-500">Ready to Create</p>
                                    <p className="text-sm text-slate-400 max-w-xs mt-2">Select a mode and configure your settings to begin.</p>
                                </div>
                            )}
                        </div>
                        )}
                    </div>

                    {/* Image Variations Gallery */}
                    {result?.imageUrls && result.imageUrls.length > 1 && (
                        <div className="mt-6">
                            <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                                {result.imageUrls.map((url, idx) => (
                                    <button key={idx} onClick={() => setSelectedResultIndex(idx)} className={`relative flex-shrink-0 w-20 h-20 rounded-lg overflow-hidden border-2 transition-all ${selectedResultIndex === idx ? 'border-indigo-600 ring-2' : 'border-slate-200 opacity-70 hover:opacity-100'}`}>
                                        <img src={url} alt={`Var ${idx}`} className="w-full h-full object-cover" />
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                  </>
              )}
            </div>
          </div>
          
        </div>
      </main>
    </div>
  );
};

export default App;