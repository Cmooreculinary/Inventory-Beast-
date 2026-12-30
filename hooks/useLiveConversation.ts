import { useState, useRef, useCallback, useEffect } from 'react';

export const useLiveConversation = ({
  onError,
  onTranscript,
}: {
  onError: (error: string) => void;
  onTranscript?: (text: string) => void;
}) => {
  const [isLive, setIsLive] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const recognitionRef = useRef<any>(null);

  const stopConversation = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already-stopped recognition errors
    }
    recognitionRef.current = null;
    setIsLive(false);
    setLiveTranscript('');
  }, []);

  const startConversation = useCallback(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      onError('Voice dictation is not supported in this browser.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    let finalText = '';
    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalText += `${transcript} `;
        } else {
          interim += transcript;
        }
      }
      setLiveTranscript((finalText + interim).trim());
    };

    recognition.onerror = (event: any) => {
      onError(`Voice input error: ${event.error}`);
      stopConversation();
    };

    recognition.onend = () => {
      const result = finalText.trim();
      if (result && onTranscript) {
        onTranscript(result);
      }
      setIsLive(false);
      setLiveTranscript('');
      recognitionRef.current = null;
    };

    try {
      recognitionRef.current = recognition;
      recognition.start();
      setIsLive(true);
    } catch {
      onError('Could not start microphone dictation.');
      stopConversation();
    }
  }, [onError, onTranscript, stopConversation]);

  useEffect(() => {
    return () => {
      stopConversation();
    };
  }, [stopConversation]);

  return {
    isLive,
    startConversation,
    stopConversation,
    liveTranscript,
    isSpeaking: false,
  };
};
