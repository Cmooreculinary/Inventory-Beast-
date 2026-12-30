import React, { useState, useRef, useEffect } from 'react';
import { BotIcon, XIcon, MicrophoneIcon, StopIcon, SparklesIcon, SoundOnIcon, MapPinIcon } from './icons';
import { streamChatResponse, generateSpeech, GroundingSource } from '../services/geminiService';
import { useLiveConversation } from '../hooks/useLiveConversation';

type Message = {
  sender: 'user' | 'bot';
  text: string;
  sources?: GroundingSource[];
};

type AssistantMode = 'chat' | 'search' | 'maps';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const AIAssistant: React.FC<{ isOpen: boolean; onClose: () => void; selectedLLM: string }> = ({
  isOpen,
  onClose,
  selectedLLM,
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AssistantMode>('chat');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [latLng, setLatLng] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [playingMessage, setPlayingMessage] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { isLive, startConversation, stopConversation, liveTranscript } = useLiveConversation({
    onError: (e) => setError(e),
    onTranscript: (text) => setInput((prev) => (prev ? `${prev} ${text}` : text)),
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveTranscript]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const handleSpeak = async (text: string) => {
    if (playingMessage) return;
    setPlayingMessage(text);
    setError(null);
    try {
      const { data, mimeType } = await generateSpeech(text);
      const audio = new Audio(`data:${mimeType};base64,${data}`);
      audioRef.current = audio;
      audio.onended = () => setPlayingMessage(null);
      audio.onerror = () => {
        setError('Failed to play audio.');
        setPlayingMessage(null);
      };
      await audio.play();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speech error.');
      setPlayingMessage(null);
    }
  };

  const handleModeChange = (newMode: AssistantMode) => {
    setMode(newMode);
    setError(null);
    if (newMode === 'maps' && !latLng && navigator.geolocation) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLatLng({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
          setIsLocating(false);
        },
        (err) => {
          setError(`Location unavailable: ${err.message}. Maps search will still run without GPS bias.`);
          setIsLocating(false);
        }
      );
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const currentInput = input.trim();
    const userMessage: Message = { sender: 'user', text: currentInput };
    const history = [
      ...messages.filter((m) => m.text.trim() && !m.text.startsWith('Error:')),
      userMessage,
    ].map(({ sender, text }) => ({ sender, text }));

    setMessages((prev) => [...prev, userMessage, { sender: 'bot', text: '' }]);
    setInput('');
    setIsLoading(true);
    setError(null);

    try {
      await streamChatResponse(
        history,
        mode,
        selectedLLM,
        mode === 'maps' ? latLng : null,
        (delta) => {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [...prev.slice(0, -1), { ...last, text: last.text + delta }];
          });
        },
        (sources) => {
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return [...prev.slice(0, -1), { ...last, sources }];
          });
        }
      );
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
      setError(errorMessage);
      setMessages((prev) => [...prev.slice(0, -1), { sender: 'bot', text: `Error: ${errorMessage}` }]);
    } finally {
      setIsLoading(false);
    }
  };

  const glassButtonBase = 'backdrop-blur-md border rounded-full transition-colors duration-200';

  const ModeButton: React.FC<{ current: AssistantMode; target: AssistantMode; children: React.ReactNode }> = ({
    current,
    target,
    children,
  }) => (
    <button
      onClick={() => handleModeChange(target)}
      className={`px-3 py-1 text-xs font-semibold flex items-center gap-1 ${glassButtonBase} ${
        current === target
          ? 'bg-brand-accent/20 border-brand-accent/30 text-brand-text'
          : 'bg-brand-text/5 border-brand-text/10 text-brand-text-muted hover:bg-brand-text/10'
      }`}
    >
      {children}
    </button>
  );

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-6 right-6 z-50 w-[400px] max-w-[calc(100vw-2rem)] h-[600px] max-h-[calc(100vh-3rem)] bg-brand-surface/90 backdrop-blur-xl rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-brand-text/10">
      <header className="flex items-center justify-between p-4 bg-black/20 border-b border-brand-text/10">
        <div className="flex items-center gap-2">
          <BotIcon className="w-6 h-6 text-brand-accent" />
          <div>
            <h2 className="text-lg font-bold text-brand-text font-serif leading-tight">AI Assistant</h2>
            <p className="text-[10px] text-brand-text-muted">
              {mode === 'search' ? 'Google Search grounded' : mode === 'maps' ? 'Google Maps grounded' : selectedLLM}
            </p>
          </div>
        </div>
        <button onClick={onClose} className="text-brand-text-muted hover:text-brand-text">
          <XIcon className="w-6 h-6" />
        </button>
      </header>

      <div className="flex-grow p-4 overflow-y-auto">
        <div className="flex flex-col gap-4">
          {messages.length === 0 && (
            <div className="text-center text-brand-text-muted text-xs py-8">
              Ask about par levels, menu costing, live distributor prices (Search), or nearby suppliers (Maps).
            </div>
          )}
          {messages.map((msg, i) => (
            <div key={i} className={`flex gap-3 ${msg.sender === 'user' ? 'justify-end' : ''}`}>
              {msg.sender === 'bot' && (
                <div className="w-8 h-8 rounded-full bg-brand-accent/20 flex-shrink-0 flex items-center justify-center">
                  <SparklesIcon className="w-5 h-5 text-brand-accent" />
                </div>
              )}
              <div
                className={`max-w-[82%] p-3 rounded-2xl backdrop-blur-md border ${
                  msg.sender === 'user'
                    ? 'bg-brand-accent/30 border-brand-accent/30 text-brand-text rounded-br-none'
                    : 'bg-brand-text/5 border-brand-text/10 text-brand-text rounded-bl-none'
                }`}
              >
                <p className="text-sm whitespace-pre-wrap">{msg.text || (isLoading && i === messages.length - 1 ? '...' : '')}</p>
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-brand-text/20">
                    <h4 className="text-xs font-bold mb-1">Sources:</h4>
                    <ul className="text-xs space-y-1.5">
                      {msg.sources.map((source, idx) =>
                        isSafeHttpUrl(source.url) ? (
                          <li key={idx}>
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-brand-accent hover:underline font-medium"
                            >
                              {source.kind === 'maps' ? '📍 ' : ''}
                              {source.title}
                            </a>
                            {source.snippets && source.snippets.length > 0 && (
                              <p className="text-[11px] text-brand-text-muted italic mt-0.5">
                                “{source.snippets[0]}”
                              </p>
                            )}
                          </li>
                        ) : null
                      )}
                    </ul>
                  </div>
                )}
                {msg.sender === 'bot' && msg.text && !msg.text.startsWith('Error:') && (
                  <button
                    onClick={() => handleSpeak(msg.text)}
                    disabled={!!playingMessage}
                    className="mt-2 text-brand-text-muted hover:text-brand-text disabled:text-gray-500"
                    title="Read aloud"
                  >
                    <SoundOnIcon className={`w-4 h-4 ${playingMessage === msg.text ? 'text-green-400' : ''}`} />
                  </button>
                )}
              </div>
            </div>
          ))}
          {liveTranscript && (
            <div className="text-xs italic text-brand-accent text-right px-2">
              Listening: {liveTranscript}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {error && (
        <div className="p-2 text-xs bg-red-900/50 text-red-200 border-t border-brand-text/10 flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError(null)}><XIcon className="w-3.5 h-3.5" /></button>
        </div>
      )}

      <div className="p-4 border-t border-brand-text/10 bg-black/20">
        <div className="flex items-center justify-center gap-2 mb-2">
          <ModeButton current={mode} target="chat">Chat</ModeButton>
          <ModeButton current={mode} target="search">Search</ModeButton>
          <ModeButton current={mode} target="maps">
            <MapPinIcon className="w-3 h-3" /> Maps
          </ModeButton>
        </div>
        {isLocating && (
          <p className="text-xs text-center text-brand-accent animate-pulse mb-1">Getting your location...</p>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Ask me anything..."
            className="flex-grow bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg px-3 py-2 focus:ring-2 focus:ring-brand-accent text-brand-text outline-none text-sm"
          />
          <button
            onClick={handleSend}
            disabled={isLoading || !input.trim()}
            className="px-3 py-2 text-xs font-bold rounded-lg bg-brand-accent text-white hover:bg-brand-accent-hover disabled:opacity-50"
          >
            Send
          </button>
          <button
            onClick={!isLive ? startConversation : stopConversation}
            title={isLive ? 'Stop dictation' : 'Dictate message'}
            className={`p-2.5 rounded-full transition-colors backdrop-blur-md border ${
              isLive
                ? 'bg-red-500/30 border-red-500/40 text-white animate-pulse'
                : 'bg-brand-text/10 text-brand-text border-brand-text/20 hover:bg-brand-text/20'
            }`}
          >
            {isLive ? <StopIcon className="w-4 h-4" /> : <MicrophoneIcon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AIAssistant;