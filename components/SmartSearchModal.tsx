import React, { useState, useRef } from 'react';
import { InventoryItem } from '../types';
import { smartSearchMatch } from '../services/geminiService';
import { SparklesIcon, XIcon } from './icons';

interface SmartSearchModalProps {
  inventory: InventoryItem[];
  onClose: () => void;
}

const SmartSearchModal: React.FC<SmartSearchModalProps> = ({ inventory, onClose }) => {
  const [queryText, setQueryText] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [results, setResults] = useState<Array<{ item: InventoryItem; score: number }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSearch = async () => {
    if (!inventory.length) {
      setError('Add inventory items before searching.');
      return;
    }
    if (!queryText.trim() && !mediaFile) {
      setError('Enter a description or attach an image/audio clip.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const ranked = await smartSearchMatch(inventory, queryText.trim(), mediaFile);
      const itemMap = new Map(inventory.map((i) => [i.id, i]));
      setResults(
        ranked
          .map((r) => ({ item: itemMap.get(r.id)!, score: r.score }))
          .filter((r) => Boolean(r.item))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-brand-surface border border-brand-text/20 rounded-xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-brand-text/10">
          <div className="flex items-center gap-2">
            <SparklesIcon className="w-5 h-5 text-brand-accent" />
            <h2 className="text-lg font-bold font-serif text-brand-text">Smart Search &amp; Match</h2>
          </div>
          <button onClick={onClose} className="text-brand-text-muted hover:text-brand-text">
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <p className="text-xs text-brand-text-muted">
            Match inventory items by meaning using text, a photo, or an audio clip (cosine similarity ranking).
          </p>
          {error && (
            <div className="bg-red-900/50 border border-red-500 text-red-200 p-2 rounded text-xs">{error}</div>
          )}
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="e.g., spicy sauce base, breakfast dairy, seafood..."
            className="w-full bg-black/20 border border-brand-text/20 rounded-lg px-3 py-2 text-sm text-brand-text outline-none focus:ring-2 focus:ring-brand-accent"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand-text/10 border border-brand-text/20 text-brand-text hover:bg-brand-text/20"
            >
              {mediaFile ? `Attached: ${mediaFile.name}` : 'Attach Image or Audio'}
            </button>
            {mediaFile && (
              <button onClick={() => setMediaFile(null)} className="text-xs text-red-300 hover:underline">
                Clear
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*,audio/*"
              onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <button
              onClick={handleSearch}
              disabled={isLoading}
              className="ml-auto px-4 py-1.5 text-xs font-bold rounded-lg bg-brand-accent text-white hover:bg-brand-accent-hover disabled:opacity-50"
            >
              {isLoading ? 'Matching...' : 'Rank Matches'}
            </button>
          </div>

          {results.length > 0 && (
            <div className="divide-y divide-brand-text/10 border border-brand-text/10 rounded-lg bg-black/20">
              {results.slice(0, 12).map(({ item, score }) => (
                <div key={item.id} className="p-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-brand-text truncate">{item.name}</p>
                    <p className="text-xs text-brand-text-muted">
                      {item.quantity} {item.unit} • ${item.price.toFixed(2)} • {item.distributor || 'Manual'}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-brand-accent flex-shrink-0">
                    {(score * 100).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SmartSearchModal;
