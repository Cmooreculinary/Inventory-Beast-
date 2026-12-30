import React, { useState, useRef } from 'react';
import { transcribeAudio } from '../services/geminiService';
import { MusicalNoteIcon, XIcon } from './icons';
import Loader from './Loader';

const AudioTranscriber: React.FC<{ selectedLLM: string }> = ({ selectedLLM }) => {
    const [audioFile, setAudioFile] = useState<File | null>(null);
    const [audioPreview, setAudioPreview] = useState<string | null>(null);
    const [result, setResult] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && file.type.startsWith('audio/')) {
            setAudioFile(file);
            setResult(null);
            setError(null);
            setAudioPreview(URL.createObjectURL(file));
        } else if (file) {
            setError('Please select a valid audio file.');
        }
    };

    const clearAudio = () => {
        setAudioFile(null);
        setAudioPreview(null);
        if(fileInputRef.current) fileInputRef.current.value = "";
    }
    
    const handleTranscribe = async () => {
        if (!audioFile) {
            setError('Please upload an audio file.');
            return;
        }
        setError(null);
        setIsLoading(true);
        setResult(null);
        try {
            const transcription = await transcribeAudio(audioFile, selectedLLM);
            setResult(transcription);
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
            <h2 className="text-lg font-bold text-brand-text font-serif -mb-2">Audio Transcription</h2>
            
            {error && (
                <div className="bg-red-900/50 border border-red-500 text-red-200 p-3 rounded-lg text-sm flex justify-between items-center">
                    <span>{error}</span>
                    <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
                </div>
            )}

            <div className="flex flex-col items-center justify-center bg-black/20 border-2 border-dashed border-brand-text/20 rounded-lg p-4 h-32">
                {audioPreview ? (
                    <div className='w-full text-center'>
                        <audio src={audioPreview} controls className="w-full" />
                        <button onClick={clearAudio} className="text-red-400 text-xs mt-2 hover:underline">Remove audio</button>
                    </div>
                ) : (
                    <>
                        <MusicalNoteIcon className="w-12 h-12 text-brand-text-muted/70 mb-2"/>
                        <button onClick={() => fileInputRef.current?.click()} className={`text-sm font-semibold py-1 px-3 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}>Select File</button>
                        <input type="file" accept="audio/*" ref={fileInputRef} onChange={handleFileChange} className="hidden" />
                    </>
                )}
            </div>
            
            <button onClick={handleTranscribe} disabled={isLoading || !audioFile} className={`w-full font-bold py-2 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}>Transcribe Audio</button>

            {(isLoading || result) && (
                <div className={`flex-grow p-3 rounded-lg overflow-y-auto min-h-0 ${glassInputBase}`}>
                    {isLoading && <Loader message="Transcribing..." />}
                    {result && (
                        <div>
                            <h3 className="font-bold mb-2 text-brand-text-muted">Transcription:</h3>
                            <p className="text-sm whitespace-pre-wrap">{result}</p>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default AudioTranscriber;