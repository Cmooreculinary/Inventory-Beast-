import React, { useState, useRef } from 'react';
import { generateImage, generateVideoWithVeo } from '../services/geminiService';
import { WandSparklesIcon, XIcon, PhotoIcon, VideoCameraIcon } from './icons';
import Loader from './Loader';

const aspectRatios = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"];
const videoAspectRatios = ["16:9", "9:16"];
const imageSizes = ["1K", "2K", "4K"];
const models = [
    { value: 'gemini-3.1-flash-lite-image', label: 'Fast (Flash Lite Image)' },
    { value: 'gemini-nano-banana-3', label: 'Studio Quality (Nano Banana 3)' }
];

const ImageGenerator: React.FC = () => {
    const [studioTab, setStudioTab] = useState<'image' | 'video'>('image');
    const [prompt, setPrompt] = useState('');
    const [aspectRatio, setAspectRatio] = useState('1:1');
    const [videoAspectRatio, setVideoAspectRatio] = useState<'16:9' | '9:16'>('16:9');
    const [imageSize, setImageSize] = useState('1K');
    const [selectedModel, setSelectedModel] = useState('gemini-3.1-flash-lite-image');
    
    // Image-to-Image / editing states
    const [baseImage, setBaseImage] = useState<File | null>(null);
    const [baseImagePreview, setBaseImagePreview] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    
    const [generatedImage, setGeneratedImage] = useState<string | null>(null);
    const [generatedVideo, setGeneratedVideo] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = (file: File) => {
        if (!file.type.startsWith('image/')) {
            setError('Please upload a valid image file.');
            return;
        }
        setBaseImage(file);
        const reader = new FileReader();
        reader.onloadend = () => {
            setBaseImagePreview(reader.result as string);
        };
        reader.readAsDataURL(file);
    };

    const onDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const onDragLeave = () => {
        setIsDragging(false);
    };

    const onDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleFileChange(e.dataTransfer.files[0]);
        }
    };

    const handleClearBaseImage = () => {
        setBaseImage(null);
        setBaseImagePreview(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleGenerate = async () => {
        if (!prompt.trim()) {
            setError(studioTab === 'video' ? 'Please enter animation or motion instructions.' : 'Please enter a description or editing prompt.');
            return;
        }
        
        if (studioTab === 'video' && !baseImage) {
            setError('Veo Video Generation requires a source photo to animate. Please upload a photo above.');
            return;
        }

        setError(null);
        setIsLoading(true);
        setGeneratedImage(null);
        setGeneratedVideo(null);

        try {
            if (studioTab === 'image') {
                const imageUrl = await generateImage(
                    prompt, 
                    aspectRatio, 
                    imageSize, 
                    selectedModel, 
                    baseImage || undefined
                );
                setGeneratedImage(imageUrl);
            } else {
                // Video Generation using Veo
                const videoUrl = await generateVideoWithVeo(
                    baseImage!,
                    prompt,
                    videoAspectRatio
                );
                setGeneratedVideo(videoUrl);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };

    const glassButtonBase = 'backdrop-blur-md border rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed';
    const glassInputBase = 'bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg focus:ring-2 focus:ring-brand-accent focus:border-brand-accent outline-none transition';

    return (
        <div className="flex flex-col h-full bg-brand-surface/20 border border-brand-text/10 rounded-lg p-4">
            {/* Tab Toggles */}
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-brand-text/10 gap-4">
                <h2 className="text-xl font-bold text-brand-text font-serif flex items-center gap-2">
                    <WandSparklesIcon className="w-5 h-5 text-brand-accent" />
                    <span>AI Creative Studio</span>
                </h2>
                <div className="flex bg-black/30 p-1 rounded-lg border border-brand-text/10">
                    <button
                        onClick={() => { setStudioTab('image'); setError(null); }}
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition ${studioTab === 'image' ? 'bg-brand-accent text-white shadow' : 'text-brand-text-muted hover:text-brand-text'}`}
                    >
                        Image Generator
                    </button>
                    <button
                        onClick={() => { setStudioTab('video'); setError(null); }}
                        className={`px-3 py-1 text-xs font-semibold rounded-md transition flex items-center gap-1 ${studioTab === 'video' ? 'bg-brand-accent text-white shadow' : 'text-brand-text-muted hover:text-brand-text'}`}
                    >
                        <VideoCameraIcon className="w-3.5 h-3.5" />
                        <span>Omni Video</span>
                    </button>
                </div>
            </div>
            
            {error && (
                <div className="bg-red-900/50 border border-red-500 text-red-200 p-3 rounded-lg mb-4 text-sm flex justify-between items-center transition-all animate-bounce">
                    <span>{error}</span>
                    <button onClick={() => setError(null)} className="p-1 hover:bg-black/20 rounded-full"><XIcon className="w-4 h-4" /></button>
                </div>
            )}

            <div className="flex-grow flex flex-col gap-4 overflow-y-auto pr-1">
                {/* Visual Canvas Panel */}
                <div className="relative min-h-[220px] md:min-h-[300px] flex items-center justify-center bg-black/30 border-2 border-dashed border-brand-text/20 rounded-xl overflow-hidden shadow-inner">
                    {isLoading && (
                        <Loader 
                            message={studioTab === 'video' 
                                ? "Generating video with Omni Flash..." 
                                : "Translating prompt into elegant layout..."
                            } 
                        />
                    )}
                    
                    {generatedImage && !isLoading && studioTab === 'image' && (
                        <div className="w-full h-full flex flex-col items-center">
                            <img src={generatedImage} alt={prompt} className="w-full h-full object-contain rounded-xl" />
                            <a 
                                href={generatedImage} 
                                download="ai-masterpiece.jpg" 
                                className="absolute bottom-3 right-3 px-3 py-1.5 text-xs font-bold rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-md border border-white/15 shadow-md transition-all active:scale-95"
                            >
                                Download Resolution
                            </a>
                        </div>
                    )}

                    {generatedVideo && !isLoading && studioTab === 'video' && (
                        <div className="w-full h-full flex flex-col items-center justify-center p-1">
                            <video 
                                src={generatedVideo} 
                                controls 
                                autoPlay 
                                loop 
                                playsInline
                                className="w-full h-full max-h-[320px] object-contain rounded-xl" 
                            />
                            <a 
                                href={generatedVideo} 
                                download="veo-masterpiece.mp4" 
                                className="absolute bottom-3 right-3 px-3 py-1.5 text-xs font-bold rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-md border border-white/15 shadow-md transition-all active:scale-95"
                            >
                                Download Video
                            </a>
                        </div>
                    )}

                    {!generatedImage && !generatedVideo && !isLoading && (
                        <div className="text-center text-brand-text-muted/60 p-6 flex flex-col items-center justify-center">
                            {studioTab === 'video' ? (
                                <VideoCameraIcon className="w-12 h-12 text-brand-accent/50 mb-3" />
                            ) : (
                                <WandSparklesIcon className="w-12 h-12 text-brand-accent/50 mb-3" />
                            )}
                            <p className="font-serif font-bold text-sm text-brand-text">
                                {studioTab === 'video' ? 'Veo Cinema Stream' : 'Creative Output Stream'}
                            </p>
                            <p className="text-xs text-brand-text-muted mt-1 max-w-[250px]">
                                {studioTab === 'video' 
                                    ? 'Provide a source photo and motion prompt. Your generated Veo film clip will play here.' 
                                    : 'Your generated visual asset or edited graphic will materialize here.'
                                }
                            </p>
                        </div>
                    )}
                </div>

                {/* Base reference image option */}
                <div className="border border-brand-text/10 rounded-xl p-3 bg-black/10">
                    <span className="block text-xs font-bold tracking-wider text-brand-text mb-2 text-left uppercase">
                        {studioTab === 'video' ? 'SOURCE PHOTO TO ANIMATE • REQUIRED' : 'IMAGE TRANSFORMER • OPTIONAL'}
                    </span>
                    {!baseImagePreview ? (
                        <div 
                            onDragOver={onDragOver}
                            onDragLeave={onDragLeave}
                            onDrop={onDrop}
                            onClick={() => fileInputRef.current?.click()}
                            className={`border border-dashed p-4 rounded-lg flex flex-col items-center justify-center cursor-pointer transition-all duration-200 ${isDragging ? 'bg-brand-accent/20 border-brand-accent' : 'bg-black/15 border-brand-text/10 hover:border-brand-text/30 hover:bg-black/25'}`}
                        >
                            <PhotoIcon className="w-6 h-6 text-brand-text-muted mb-1" />
                            <p className="text-xs text-brand-text-muted text-center">
                                {studioTab === 'video' 
                                    ? 'Drag or click to upload the base photo to animate' 
                                    : 'Drag or click to upload photo to Edit / Re-style'
                                }
                            </p>
                            <input 
                                type="file" 
                                ref={fileInputRef} 
                                onChange={(e) => e.target.files?.[0] && handleFileChange(e.target.files[0])} 
                                accept="image/*" 
                                className="hidden" 
                            />
                        </div>
                    ) : (
                        <div className="relative flex items-center gap-3 bg-brand-surface/40 p-2 rounded-lg border border-brand-text/15">
                            <img src={baseImagePreview} alt="Base input" className="w-12 h-12 rounded object-cover border border-brand-text/10" />
                            <div className="text-left flex-grow">
                                <p className="text-xs font-bold text-brand-text truncate max-w-[150px]">{baseImage?.name}</p>
                                <p className="text-[10px] text-brand-accent">
                                    {studioTab === 'video' ? 'Model: Veo Video Generative AI' : 'Mode: Image-to-Image editing'}
                                </p>
                            </div>
                            <button 
                                onClick={handleClearBaseImage} 
                                className="p-1 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-400 transition"
                                title="Remove image"
                            >
                                <XIcon className="w-4 h-4" />
                            </button>
                        </div>
                    )}
                </div>

                {/* Text prompts */}
                <div>
                    <label htmlFor="studio-prompt" className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1 text-left">
                        {studioTab === 'video' 
                            ? 'Motion or Animation Instructions' 
                            : baseImage 
                                ? 'Editing Instructions' 
                                : 'Describe prompt'
                        }
                    </label>
                    <textarea
                        id="studio-prompt"
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder={studioTab === 'video'
                            ? "e.g., A slow cinematic zoom into the steam rising, camera rotating gently..."
                            : baseImage 
                                ? "e.g., Change the background to a sunset beach scene, oil paint style" 
                                : "e.g., A fresh, delicious Caesar salad in a white ceramic bowl, side shot, high contrast"
                        }
                        className={`w-full p-2.5 resize-none placeholder:text-brand-text-muted/40 text-sm ${glassInputBase}`}
                        rows={3}
                    />
                </div>

                {studioTab === 'image' ? (
                    <>
                        {/* Model and Resolution configurations */}
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="studio-model" className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1 text-left">Model Quality</label>
                                <select
                                    id="studio-model"
                                    value={selectedModel}
                                    onChange={(e) => setSelectedModel(e.target.value)}
                                    className={`w-full px-2 py-2 text-xs text-brand-text ${glassInputBase}`}
                                >
                                    {models.map(m => (
                                        <option key={m.value} value={m.value} className="bg-brand-surface text-brand-text text-xs">
                                            {m.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor="studio-size" className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1 text-left">Resolution</label>
                                <select
                                    id="studio-size"
                                    value={imageSize}
                                    onChange={(e) => setImageSize(e.target.value)}
                                    className={`w-full px-2 py-2 text-xs text-brand-text ${glassInputBase}`}
                                >
                                    {imageSizes.map(sz => (
                                        <option key={sz} value={sz} className="bg-brand-surface text-brand-text text-xs">
                                            {sz}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Aspect ratio options */}
                        <div>
                            <label className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1.5 text-left">Aspect Ratio</label>
                            <div className="flex flex-wrap gap-1.5">
                                {aspectRatios.map((ar) => (
                                    <button
                                        key={ar}
                                        onClick={() => setAspectRatio(ar)}
                                        className={`px-2.5 py-1 text-xs rounded transition-all duration-150 border ${aspectRatio === ar ? 'bg-brand-accent/30 border-brand-accent text-brand-text font-bold shadow-sm scale-105' : 'bg-black/10 border-brand-text/10 text-brand-text-muted hover:border-brand-text/25 hover:text-brand-text'}`}
                                    >
                                        {ar}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </>
                ) : (
                    <>
                        {/* Veo specific video settings */}
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1 text-left">Video Model</label>
                                <div className={`w-full px-3 py-2 text-xs text-brand-accent font-bold bg-black/10 border border-brand-text/15 rounded-lg text-left`}>
                                    Gemini Omni 1.2 Flash
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1 text-left">Quality Preset</label>
                                <div className={`w-full px-3 py-2 text-xs text-brand-text-muted bg-black/10 border border-brand-text/15 rounded-lg text-left`}>
                                    720p • 6s clip
                                </div>
                            </div>
                        </div>

                        {/* Video aspect ratio options */}
                        <div>
                            <label className="block text-xs font-bold tracking-wider uppercase text-brand-text-muted mb-1.5 text-left">Video Aspect Ratio</label>
                            <div className="flex gap-2">
                                {videoAspectRatios.map((ar) => (
                                    <button
                                        key={ar}
                                        onClick={() => setVideoAspectRatio(ar as any)}
                                        className={`px-4 py-1.5 text-xs rounded transition-all duration-150 border flex items-center gap-1.5 ${videoAspectRatio === ar ? 'bg-brand-accent/30 border-brand-accent text-brand-text font-bold shadow-sm scale-105' : 'bg-black/10 border-brand-text/10 text-brand-text-muted hover:border-brand-text/25 hover:text-brand-text'}`}
                                    >
                                        <span className={`w-3.5 h-2 border border-current rounded-sm ${ar === '9:16' ? 'rotate-90 origin-center' : ''}`}></span>
                                        <span>{ar === '16:9' ? 'Landscape (16:9)' : 'Portrait (9:16)'}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </>
                )}
            </div>

            <button
                onClick={handleGenerate}
                disabled={isLoading}
                className={`w-full mt-4 font-serif font-bold py-3 text-base flex justify-center items-center gap-2 ${glassButtonBase} bg-brand-accent border-brand-accent-hover text-white hover:bg-brand-accent-hover shadow-lg active:scale-95`}
            >
                {studioTab === 'video' ? (
                    <>
                        <VideoCameraIcon className="w-5 h-5 animate-pulse" />
                        <span>Animate Photo with Omni Flash</span>
                    </>
                ) : (
                    <>
                        <WandSparklesIcon className="w-5 h-5" />
                        <span>{baseImage ? 'Perform Image Transformation' : 'Generate Graphic Asset'}</span>
                    </>
                )}
            </button>
        </div>
    );
};

export default ImageGenerator;
