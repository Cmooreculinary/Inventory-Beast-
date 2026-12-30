import React, { useState, useRef } from 'react';
import { analyzeVideo } from '../services/geminiService';
import { VideoCameraIcon, XIcon } from './icons';
import Loader from './Loader';

const VideoAnalyzer: React.FC<{ selectedLLM: string }> = ({ selectedLLM }) => {
    const [prompt, setPrompt] = useState('');
    const [videoFile, setVideoFile] = useState<File | null>(null);
    const [videoPreview, setVideoPreview] = useState<string | null>(null);
    const [result, setResult] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && file.type.startsWith('video/')) {
            setVideoFile(file);
            setResult(null);
            setError(null);
            setVideoPreview(URL.createObjectURL(file));
        } else if (file) {
            setError('Please select a valid video file.');
        }
    };
    
    const clearVideo = () => {
        setVideoFile(null);
        setVideoPreview(null);
        if(fileInputRef.current) fileInputRef.current.value = "";
    }

    const handleAnalyze = async () => {
        if (!prompt.trim()) {
            setError('Please enter a prompt.');
            return;
        }
        if (!videoFile) {
            setError('Please upload a video file.');
            return;
        }
        setError(null);
        setIsLoading(true);
        setResult(null);
        try {
            const analysisResult = await analyzeVideo(videoFile, prompt, selectedLLM);
            setResult(analysisResult);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };
    
    const glassButtonBase = 'backdrop-blur-md border rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed';
    const glassInputBase = 'bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg focus:ring-2 focus:ring-brand-accent focus:border-brand-accent outline-none transition';


    return (
        <div className="flex flex-col h-full bg-brand-surface/20 border border-brand-text/10 rounded-lg p-4 gap-4">
            <h2 className="text-lg font-bold text-brand-text font-serif -mb-2">Video Analysis</h2>
            
            {error && (
                <div className="bg-red-900/50 border border-red-500 text-red-200 p-3 rounded-lg text-sm flex justify-between items-center">
                    <span>{error}</span>
                    <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
                </div>
            )}

            <div className="flex-grow flex flex-col items-center justify-center bg-black/20 border-2 border-dashed border-brand-text/20 rounded-lg p-2 min-h-0">
                {videoPreview ? (
                    <div className="relative w-full h-full">
                        <video src={videoPreview} controls className="w-full h-full object-contain rounded-md" />
                        <button onClick={clearVideo} className={`absolute top-2 right-2 p-1 rounded-full text-brand-text ${glassButtonBase} bg-black/30 border-brand-text/10 hover:bg-black/50`}><XIcon className="w-5 h-5"/></button>
                    </div>
                ) : (
                    <>
                        <VideoCameraIcon className="w-12 h-12 text-brand-text-muted/70 mb-2"/>
                        <p className="text-brand-text-muted text-center text-sm mb-2">Upload a video to analyze</p>
                        <button onClick={() => fileInputRef.current?.click()} className={`text-sm font-semibold py-1 px-3 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}>Select File</button>
                        <input type="file" accept="video/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" />
                    </>
                )}
            </div>

            <div>
                <label htmlFor="video-prompt" className="block text-sm font-medium text-brand-text-muted mb-1">What to look for?</label>
                <textarea
                    id="video-prompt"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g., Summarize this video, what are the key events?"
                    className={`w-full p-2 text-sm resize-none ${glassInputBase}`}
                    rows={2}
                />
            </div>

            <button onClick={handleAnalyze} disabled={isLoading || !videoFile || !prompt.trim()} className={`w-full font-bold py-2 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}>Analyze Video</button>

            {(isLoading || result) && (
                <div className={`flex-grow p-3 rounded-lg overflow-y-auto min-h-0 ${glassInputBase}`}>
                    {isLoading && <Loader message="Analyzing video..." />}
                    {result && (
                        <div>
                            <h3 className="font-bold mb-2 text-brand-text-muted">Analysis Result:</h3>
                            <p className="text-sm whitespace-pre-wrap">{result}</p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default VideoAnalyzer;