
import React, { useState, useEffect } from 'react';
import { XIcon, CheckIcon } from './icons';

interface ModalProps {
  title: string;
  content: string;
  onClose: () => void;
}

const Modal: React.FC<ModalProps> = ({ title, content, onClose }) => {
    const [copied, setCopied] = useState(false);

    const handleCopy = () => {
        navigator.clipboard.writeText(content).then(() => {
            setCopied(true);
        });
    };

    useEffect(() => {
        if (copied) {
            const timer = setTimeout(() => setCopied(false), 2000);
            return () => clearTimeout(timer);
        }
    }, [copied]);

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-brand-surface/80 backdrop-blur-xl border border-brand-text/10 rounded-lg shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="flex justify-between items-center p-4 border-b border-brand-text-muted/20">
          <h2 className="text-xl font-bold text-brand-text">{title}</h2>
          <button onClick={onClose} className="text-brand-text-muted hover:text-brand-text">
            <XIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">
          <pre className="bg-brand-bg/50 p-4 rounded-md text-brand-text whitespace-pre-wrap break-words">
            <code>{content}</code>
          </pre>
        </div>
        <div className="p-4 border-t border-brand-text-muted/20 flex justify-end">
            <button
                onClick={handleCopy}
                className="flex items-center justify-center px-4 py-2 bg-brand-accent hover:bg-brand-accent-hover border border-brand-accent-hover text-white font-semibold rounded-lg transition-colors duration-200 disabled:opacity-50"
            >
                {copied ? <CheckIcon className="w-5 h-5 mr-2"/> : null}
                {copied ? 'Copied!' : 'Copy to Clipboard'}
            </button>
        </div>
      </div>
    </div>
  );
};

export default Modal;