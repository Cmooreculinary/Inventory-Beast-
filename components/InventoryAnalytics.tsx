import React, { useState } from 'react';
import { analyzeInventory } from '../services/geminiService';
import { ChartBarIcon, XIcon, ClipboardListIcon } from './icons';
import Loader from './Loader';
import { InventoryItem } from '../types';

interface InventoryAnalyticsProps {
    inventory: InventoryItem[];
    selectedLLM: string;
}

const InventoryAnalytics: React.FC<InventoryAnalyticsProps> = ({ inventory, selectedLLM }) => {
    const [result, setResult] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleAnalyze = async () => {
        if (inventory.length === 0) {
            setError('Your inventory is empty. Please add items before running analytics.');
            return;
        }
        setError(null);
        setIsLoading(true);
        setResult(null);
        try {
            const analysisResult = await analyzeInventory(inventory, selectedLLM);
            setResult(analysisResult);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'An unknown error occurred.');
        } finally {
            setIsLoading(false);
        }
    };
    
    const glassButtonBase = 'backdrop-blur-md border rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed';

    return (
        <div className="flex flex-col h-full bg-brand-surface/20 border border-brand-text/10 rounded-lg p-4">
            <h2 className="text-lg font-bold text-brand-text mb-2 font-serif">Inventory Analytics</h2>
            <p className="text-sm text-brand-text-muted/80 mb-4">Get AI-powered insights into your stock, costs, and potential savings.</p>

            {error && (
                <div className="bg-red-900/50 border border-red-500 text-red-200 p-3 rounded-lg mb-4 text-sm flex justify-between items-center">
                    <span>{error}</span>
                    <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
                </div>
            )}

            <div className="flex-grow flex flex-col min-h-0">
                <div className="relative flex-grow p-3 bg-black/20 backdrop-blur-sm border border-brand-text/10 rounded-lg overflow-y-auto">
                    {isLoading && <Loader message="Analyzing your inventory..." />}
                    {result && !isLoading && (
                        <div className="prose prose-invert prose-sm max-w-none prose-p:text-brand-text prose-headings:text-brand-text prose-strong:text-brand-text">
                            <pre className="bg-transparent p-0 whitespace-pre-wrap font-sans">{result}</pre>
                        </div>
                    )}
                    {!result && !isLoading && (
                        <div className="flex flex-col items-center justify-center h-full text-center text-brand-text-muted/60 p-4">
                            <ClipboardListIcon className="w-16 h-16 mx-auto mb-2" />
                            {inventory.length > 0 ? (
                                 <p>Click "Analyze Inventory" to get started.</p>
                            ) : (
                                <p>Add items to your inventory list to enable analysis.</p>
                            )}
                        </div>
                    )}
                </div>
            </div>

            <button
                onClick={handleAnalyze}
                disabled={isLoading || inventory.length === 0}
                className={`w-full mt-4 text-lg font-bold py-3 flex items-center justify-center gap-2 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}
            >
                <ChartBarIcon className="w-6 h-6" />
                Analyze Inventory
            </button>
        </div>
    );
};

export default InventoryAnalytics;