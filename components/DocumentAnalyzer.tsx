import React, { useState, useRef } from 'react';
import { analyzeDocumentFile } from '../services/geminiService';
import { DocumentArrowUpIcon, XIcon } from './icons';
import Loader from './Loader';

const DocumentAnalyzer: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setResult(null);
    setError(null);
  };

  const clearFile = () => {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runTask = async (task: 'summarize' | 'extract' | 'doc') => {
    if (!file) {
      setError('Upload a PDF, Word (.docx), Excel (.xlsx), or PowerPoint (.pptx) file first.');
      return;
    }
    if (task === 'doc' && !prompt.trim()) {
      setError('Enter a question about the uploaded file.');
      return;
    }
    setError(null);
    setIsLoading(true);
    setResult(null);
    try {
      const output = await analyzeDocumentFile(file, task, prompt);
      setResult(output);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const glassButtonBase =
    'backdrop-blur-md border rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed';
  const glassInputBase =
    'bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg focus:ring-2 focus:ring-brand-accent focus:border-brand-accent outline-none transition';

  return (
    <div className="flex flex-col h-full bg-brand-surface/20 border border-brand-text/10 rounded-lg p-4 gap-3">
      <div>
        <h2 className="text-lg font-bold text-brand-text font-serif">Docs &amp; Files Analysis</h2>
        <p className="text-xs text-brand-text-muted">Upload PDF, DOCX, XLSX, or PPTX files to summarize, extract data, or ask questions.</p>
      </div>

      {error && (
        <div className="bg-red-900/50 border border-red-500 text-red-200 p-2.5 rounded-lg text-xs flex justify-between items-center">
          <span>{error}</span>
          <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
        </div>
      )}

      <div className="flex flex-col items-center justify-center bg-black/20 border-2 border-dashed border-brand-text/20 rounded-lg p-4">
        {file ? (
          <div className="flex items-center justify-between w-full gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-brand-text truncate">{file.name}</p>
              <p className="text-xs text-brand-text-muted">{(file.size / 1024).toFixed(1)} KB</p>
            </div>
            <button onClick={clearFile} className="p-1.5 rounded-full bg-red-500/20 text-red-300">
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <>
            <DocumentArrowUpIcon className="w-10 h-10 text-brand-text-muted/70 mb-2" />
            <button
              onClick={() => fileInputRef.current?.click()}
              className={`text-sm font-semibold py-1.5 px-3 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}
            >
              Select Document
            </button>
            <input
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              ref={fileInputRef}
              onChange={handleFileChange}
              className="hidden"
            />
          </>
        )}
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => runTask('summarize')}
          disabled={isLoading || !file}
          className={`flex-1 py-2 text-xs font-bold ${glassButtonBase} bg-brand-text/10 border-brand-text/20 text-brand-text hover:bg-brand-text/20`}
        >
          Summarize Key Points
        </button>
        <button
          onClick={() => runTask('extract')}
          disabled={isLoading || !file}
          className={`flex-1 py-2 text-xs font-bold ${glassButtonBase} bg-brand-text/10 border-brand-text/20 text-brand-text hover:bg-brand-text/20`}
        >
          Extract Structured Data
        </button>
      </div>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Ask a question grounded in the uploaded file..."
        className={`w-full p-2 text-sm resize-none ${glassInputBase}`}
        rows={2}
      />

      <button
        onClick={() => runTask('doc')}
        disabled={isLoading || !file || !prompt.trim()}
        className={`w-full font-bold py-2 text-sm ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}
      >
        Ask Document
      </button>

      {(isLoading || result) && (
        <div className={`relative flex-grow p-3 rounded-lg overflow-y-auto min-h-[120px] ${glassInputBase}`}>
          {isLoading && <Loader message="Analyzing document..." />}
          {result && !isLoading && (
            <pre className="text-xs whitespace-pre-wrap font-sans text-brand-text">{result}</pre>
          )}
        </div>
      )}
    </div>
  );
};

export default DocumentAnalyzer;
