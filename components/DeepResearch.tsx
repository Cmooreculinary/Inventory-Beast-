import React, { useState, useRef, useEffect } from 'react';
import { startDeepResearch, pollDeepResearch, GroundingSource } from '../services/geminiService';
import { SparklesIcon, XIcon } from './icons';
import Loader from './Loader';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const DeepResearch: React.FC = () => {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [thoughts, setThoughts] = useState<string[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [sources, setSources] = useState<GroundingSource[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    };
  }, []);

  const schedulePoll = (interactionId: string) => {
    pollTimerRef.current = window.setTimeout(async () => {
      try {
        const res = await pollDeepResearch(interactionId);
        setStatus(res.status);
        if (res.thoughts.length) setThoughts(res.thoughts);
        if (res.status === 'completed') {
          setReport(res.text || 'Research finished without text output.');
          setSources(res.sources || []);
          setIsRunning(false);
        } else if (res.status === 'failed') {
          setError(res.error || 'Deep research failed.');
          setIsRunning(false);
        } else {
          schedulePoll(interactionId);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to poll research status.');
        setIsRunning(false);
      }
    }, 5000);
  };

  const handleStart = async () => {
    if (!query.trim() || isRunning) return;
    if (pollTimerRef.current) window.clearTimeout(pollTimerRef.current);
    setError(null);
    setReport(null);
    setSources([]);
    setThoughts([]);
    setStatus('starting');
    setIsRunning(true);

    try {
      const { interactionId, status: initialStatus } = await startDeepResearch(query.trim());
      setStatus(initialStatus);
      schedulePoll(interactionId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start deep research.');
      setIsRunning(false);
      setStatus(null);
    }
  };

  const glassButtonBase =
    'backdrop-blur-md border rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed';
  const glassInputBase =
    'bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg focus:ring-2 focus:ring-brand-accent focus:border-brand-accent outline-none transition';

  return (
    <div className="flex flex-col h-full bg-brand-surface/20 border border-brand-text/10 rounded-lg p-4 gap-3">
      <div>
        <h2 className="text-lg font-bold text-brand-text font-serif flex items-center gap-2">
          <SparklesIcon className="w-5 h-5 text-brand-accent" />
          <span>Deep Research</span>
        </h2>
        <p className="text-xs text-brand-text-muted">
          Run multi-step web research on wholesale pricing trends, suppliers, or food supply chains.
        </p>
      </div>

      {error && (
        <div className="bg-red-900/50 border border-red-500 text-red-200 p-2.5 rounded-lg text-xs flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
        </div>
      )}

      <textarea
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="e.g., Compare wholesale produce distributors and olive oil price trends for independent restaurants in 2026."
        className={`w-full p-2.5 text-sm resize-none ${glassInputBase}`}
        rows={3}
      />

      <button
        onClick={handleStart}
        disabled={isRunning || !query.trim()}
        className={`w-full font-bold py-2 text-sm ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}
      >
        {isRunning ? `Researching (${status || 'in_progress'})...` : 'Start Deep Research'}
      </button>

      <div className={`relative flex-grow p-3 rounded-lg overflow-y-auto min-h-[160px] ${glassInputBase}`}>
        {isRunning && (
          <div className="space-y-3">
            <Loader message="Gathering sources and synthesizing findings..." />
            {thoughts.length > 0 && (
              <div className="mt-2 space-y-1 border-t border-brand-text/10 pt-2">
                <p className="text-[11px] font-bold uppercase text-brand-accent">Progress Notes</p>
                {thoughts.slice(-4).map((t, i) => (
                  <p key={i} className="text-xs text-brand-text-muted italic">{t}</p>
                ))}
              </div>
            )}
          </div>
        )}
        {report && !isRunning && (
          <div className="space-y-3">
            <pre className="text-xs whitespace-pre-wrap font-sans text-brand-text">{report}</pre>
            {sources.length > 0 && (
              <div className="border-t border-brand-text/15 pt-2">
                <h3 className="text-xs font-bold text-brand-accent mb-1">Cited Sources</h3>
                <ul className="text-xs space-y-1 list-disc list-inside">
                  {sources.map((s, i) =>
                    isSafeHttpUrl(s.url) ? (
                      <li key={i}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-accent hover:underline">
                          {s.title}
                        </a>
                      </li>
                    ) : null
                  )}
                </ul>
              </div>
            )}
          </div>
        )}
        {!isRunning && !report && (
          <p className="text-xs text-brand-text-muted/70 text-center py-8">
            Research results and cited findings will appear here.
          </p>
        )}
      </div>
    </div>
  );
};

export default DeepResearch;
