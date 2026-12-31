
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { InventoryItem, InputMode, ExportFormat } from './types';
import { processTextInventory, processImageInventory, formatInventoryForExport, processInvoiceImage, convertUnit, getUnitSuggestions } from './services/geminiService';
import { CameraIcon, MicrophoneIcon, XIcon, PencilIcon, CheckIcon, DocumentTextIcon, ClipboardListIcon, BotIcon, WandSparklesIcon, FilterIcon, VideoCameraIcon, MusicalNoteIcon, PhotoIcon, ChartBarIcon, DocumentArrowUpIcon, ArrowUpIcon, ArrowDownIcon, InformationCircleIcon, SparklesIcon, RocketLaunchIcon, BellIcon, ArrowPathIcon, SunIcon, MoonIcon } from './components/icons';
import Loader from './components/Loader';
import Modal from './components/Modal';
import AIAssistant from './components/AIAssistant';
import VideoAnalyzer from './components/VideoAnalyzer';
import AudioTranscriber from './components/AudioTranscriber';
import ImageAnalyzer from './components/ImageAnalyzer';
import InventoryAnalytics from './components/InventoryAnalytics';
import ImageGenerator from './components/ImageGenerator';
import Roadmap from './components/Roadmap';
import AppSummary from './components/AppSummary';
import DistributorReportModal from './components/DistributorReportModal';
import WelcomePage from './components/WelcomePage';
import BulkEditModal, { BulkUpdateData } from './components/BulkEditModal';
import DocumentAnalyzer from './components/DocumentAnalyzer';
import DeepResearch from './components/DeepResearch';
import SmartSearchModal from './components/SmartSearchModal';
import { toDraft, changeDraft, draftUpdates, convertDraft, type RowDraft } from './lib/rowDraft';
import { totalCents, formatCents, isBelowPar as isBelowParLevel } from './lib/inventoryMath';
import { removeFromSelection } from './lib/selection';
import { addNotice } from './lib/newItems';

// --- Types for Speech Recognition API ---
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const COMMON_UNITS = [
    "ea", "cs", "lb", "oz", "kg", "g", "mg", "L", "ml", "gal", "qt", "pt", "cup", 
    "tbsp", "tsp", "fl oz", "btl", "can", "pk", "bu", "bch", "ct", "doz", "flat", "pal"
];

// --- Helper Component: Defined outside App to prevent re-creation on render ---
interface InventoryItemRowProps {
    item: InventoryItem;
    onDelete: (id: string) => void;
    onUpdate: (id: string, field: keyof Omit<InventoryItem, 'id'>, value: string | number) => void;
    location: string;
    highlightLowStock: boolean;
    isSelected: boolean;
    onSelect: (id: string) => void;
}

const InventoryItemRow: React.FC<InventoryItemRowProps> = ({ item, onDelete, onUpdate, location, highlightLowStock, isSelected, onSelect }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editValues, setEditValues] = useState<RowDraft>(() => toDraft(item));
    const [isQuantityConverting, setIsQuantityConverting] = useState(false);
    const [listeningField, setListeningField] = useState<keyof Pick<InventoryItem, 'quantity' | 'price' | 'cost'> | null>(null);
    const recognitionRef = useRef<any>(null);
    const targetFieldRef = useRef<keyof Pick<InventoryItem, 'quantity' | 'price' | 'cost'> | null>(null);
    const [unitSuggestions, setUnitSuggestions] = useState<string[]>([]);
    const [isSuggestingUnits, setIsSuggestingUnits] = useState(false);
    // The conversion answer arrives later, so it is applied to the newest draft.
    const editValuesRef = useRef(editValues);
    editValuesRef.current = editValues;


    const handleFieldChange = useCallback((field: keyof RowDraft, value: string) => {
        setEditValues(prev => changeDraft(prev, field, value));
    }, []);


    useEffect(() => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
          console.warn("Speech Recognition API is not supported in this browser for row-level input.");
          return;
        }
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'en-US';

        recognition.onresult = (event: any) => {
          const transcript = event.results[0][0].transcript;
          if (targetFieldRef.current) {
            handleFieldChange(targetFieldRef.current, transcript);
          }
        };
        recognition.onerror = (event: any) => {
          console.error("Row speech recognition error:", event.error);
          alert(`Speech error: ${event.error}. Please check microphone permissions.`);
          setListeningField(null);
          targetFieldRef.current = null;
        };
        recognition.onend = () => {
          setListeningField(null);
          targetFieldRef.current = null;
        };
        recognitionRef.current = recognition;
        return () => recognitionRef.current?.stop();
      }, [handleFieldChange]);

    
    const handleSave = () => {
        if (!editValues.name.trim()) {
            alert("Item name cannot be empty.");
            return;
        }
        // We need to call onUpdate for each field to update the parent state.
        draftUpdates(editValues).forEach(([key, value]) => onUpdate(item.id, key, value));
        setIsEditing(false);
    };

    const handleConvertQuantity = async () => {
        const toUnit = prompt(`Convert "${editValues.quantity} ${editValues.unit}" of "${editValues.name}" to which unit? (e.g., kg, lbs, case)`);
        if (toUnit && toUnit.trim() !== '') {
            setIsQuantityConverting(true);
            // The answer belongs to the quantity and unit as they were when it was asked for.
            const asked = { quantity: editValues.quantity, unit: editValues.unit };
            try {
                const answer = await convertUnit(editValues.name, asked.quantity, asked.unit, toUnit.trim(), location);
                const next = convertDraft(editValuesRef.current, asked.quantity, answer, toUnit);
                if (!next) {
                    alert(`Cannot convert "${asked.unit}" to "${toUnit.trim()}" for this item.`);
                } else {
                    setEditValues(next);
                }
            } catch (err) {
                alert(err instanceof Error ? err.message : 'Conversion failed');
            } finally {
                setIsQuantityConverting(false);
            }
        }
    };
    
    const handleSuggestUnits = async () => {
        setIsSuggestingUnits(true);
        setUnitSuggestions([]);
        try {
            const suggestions = await getUnitSuggestions(editValues.name, editValues.unit, location);
            setUnitSuggestions(suggestions);
        } catch(err) {
            alert(err instanceof Error ? err.message : 'Failed to get suggestions.');
        } finally {
            setIsSuggestingUnits(false);
        }
    };

    const handleToggleListening = (field: 'quantity' | 'price' | 'cost', fromBox = false) => {
        if (!recognitionRef.current) {
            // Only the microphone button explains. A click into the box to type must not pop a message.
            if (!fromBox) alert("Speech recognition is not supported by your browser.");
            return;
        }
        if (listeningField === field) {
            recognitionRef.current.stop();
        } else {
            if (listeningField) {
                recognitionRef.current.stop();
            }
            targetFieldRef.current = field;
            recognitionRef.current.start();
            setListeningField(field);
        }
    };


    const commonInputClass = "bg-black/20 backdrop-blur-sm border border-brand-text/20 p-1 rounded w-full text-brand-text text-sm focus:ring-1 focus:ring-brand-accent focus:border-brand-accent outline-none";

    const isBelowPar = highlightLowStock && isBelowParLevel(item.quantity, item.parLevel);


    return (
        <tr className={`transition-colors duration-150 border-b border-brand-text-muted/10 hover:bg-brand-surface/50 ${isBelowPar ? 'bg-red-900/40 border-l-4 border-red-500' : 'border-l-4 border-transparent'}`}>
            <td className="p-2 text-center">
                <input type="checkbox" checked={isSelected} onChange={() => onSelect(item.id)} className="form-checkbox h-4 w-4 text-brand-accent bg-brand-surface border-brand-text-muted rounded focus:ring-brand-accent" />
            </td>
            {isEditing ? (
                <>
                    <td className="p-2"><input type="text" value={editValues.name} onChange={e => handleFieldChange('name', e.target.value)} className={commonInputClass}/></td>
                    <td className="p-2">
                        <div className="relative flex items-center">
                            <input 
                                type="text" 
                                value={editValues.quantity} 
                                onClick={() => handleToggleListening('quantity', true)}
                                onChange={e => handleFieldChange('quantity', e.target.value)} 
                                className={`${commonInputClass} w-24 pr-8 cursor-pointer`} 
                                placeholder="Click to speak" 
                                title="Click to input quantity by voice" 
                                disabled={isQuantityConverting} 
                            />
                             <div className="absolute right-1 flex items-center">
                                {isQuantityConverting && (
                                    <div className="w-4 h-4 border-2 border-t-transparent border-brand-accent rounded-full animate-spin"></div>
                                )}
                                <button
                                    onClick={() => handleToggleListening('quantity')}
                                    className={`p-1 rounded-full transition-colors ${listeningField === 'quantity' ? 'text-red-500 bg-red-500/20 animate-pulse' : 'text-brand-text-muted hover:text-brand-text'}`}
                                    title={listeningField === 'quantity' ? "Stop listening" : "Input quantity by voice"}
                                    disabled={isQuantityConverting}
                                >
                                    <MicrophoneIcon className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </td>
                    <td className="p-2 relative">
                        <div className="flex items-center gap-1">
                            <input
                                list={`unit-options-${item.id}`}
                                type="text"
                                value={editValues.unit}
                                onChange={e => handleFieldChange('unit', e.target.value)}
                                className={`${commonInputClass} w-20`}
                            />
                            <datalist id={`unit-options-${item.id}`}>
                                {COMMON_UNITS.map(u => <option key={u} value={u} />)}
                            </datalist>

                            <button 
                                onClick={handleConvertQuantity} 
                                disabled={isQuantityConverting}
                                className="p-1 rounded-full text-brand-text-muted hover:text-brand-accent transition-colors disabled:opacity-50" 
                                title="Convert unit"
                            >
                                {isQuantityConverting ? (
                                    <div className="w-4 h-4 border-2 border-t-transparent border-brand-accent rounded-full animate-spin"></div>
                                ) : (
                                    <ArrowPathIcon className="w-4 h-4" />
                                )}
                            </button>
                            <button onClick={handleSuggestUnits} className="p-1 rounded-full text-brand-text-muted hover:text-brand-accent transition-colors disabled:opacity-50" title="Get unit suggestions">
                                {isSuggestingUnits ? <div className="w-4 h-4 border-2 border-t-transparent border-brand-accent rounded-full animate-spin"></div> : <SparklesIcon className="w-4 h-4" />}
                            </button>
                        </div>
                        {unitSuggestions.length > 0 && (
                            <>
                                <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setUnitSuggestions([])}></div>
                                <div className="absolute z-50 top-full left-0 mt-1 bg-brand-surface border border-brand-text-muted/20 rounded-md shadow-xl p-2 flex flex-col gap-1 min-w-[120px]">
                                    <div className="text-xs text-brand-text-muted px-2 pb-1 mb-1 border-b border-brand-text-muted/10">Suggestions</div>
                                    {unitSuggestions.map(s => (
                                        <button 
                                            key={s} 
                                            onClick={() => { setEditValues(p => ({...p, unit: s})); setUnitSuggestions([]); }} 
                                            className="text-left text-sm text-brand-text hover:bg-brand-accent/20 px-2 py-1.5 rounded transition-colors"
                                        >
                                            {s}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </td>
                    <td className="p-2"><input type="text" value={editValues.distributor || ''} onChange={e => handleFieldChange('distributor', e.target.value)} className={`${commonInputClass} w-28`}/></td>
                    <td className="p-2"><input type="text" value={editValues.supplier || ''} onChange={e => handleFieldChange('supplier', e.target.value)} className={`${commonInputClass} w-28`}/></td>
                    <td className="p-2"><input type="text" value={editValues.parLevel} onChange={e => handleFieldChange('parLevel', e.target.value)} className={`${commonInputClass} w-20`}/></td>
                    <td className="p-2"><input type="text" value={editValues.previousStock} onChange={e => handleFieldChange('previousStock', e.target.value)} className={`${commonInputClass} w-20`}/></td>
                    <td className="p-2">
                        <div className="relative flex items-center">
                            <input 
                                type="text" 
                                value={editValues.cost} 
                                onClick={() => handleToggleListening('cost', true)} 
                                onChange={e => handleFieldChange('cost', e.target.value)} 
                                className={`${commonInputClass} w-24 pr-8 cursor-pointer`} 
                                placeholder="Click to speak" 
                                title="Click to input cost by voice" 
                            />
                            <div className="absolute right-1 flex items-center">
                                <button
                                    onClick={() => handleToggleListening('cost')}
                                    className={`p-1 rounded-full transition-colors ${listeningField === 'cost' ? 'text-red-500 bg-red-500/20 animate-pulse' : 'text-brand-text-muted hover:text-brand-text'}`}
                                    title={listeningField === 'cost' ? "Stop listening" : "Input cost by voice"}
                                >
                                    <MicrophoneIcon className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </td>
                    <td className="p-2">
                        <div className="relative flex items-center">
                            <input 
                                type="text" 
                                value={editValues.price} 
                                onClick={() => handleToggleListening('price', true)} 
                                onChange={e => handleFieldChange('price', e.target.value)} 
                                className={`${commonInputClass} w-24 pr-8 cursor-pointer`} 
                                placeholder="Click to speak" 
                                title="Click to input price by voice" 
                            />
                            <div className="absolute right-1 flex items-center">
                                <button
                                    onClick={() => handleToggleListening('price')}
                                    className={`p-1 rounded-full transition-colors ${listeningField === 'price' ? 'text-red-500 bg-red-500/20 animate-pulse' : 'text-brand-text-muted hover:text-brand-text'}`}
                                    title={listeningField === 'price' ? "Stop listening" : "Input price by voice"}
                                >
                                    <MicrophoneIcon className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </td>
                </>
            ) : (
                <>
                    <td className="p-3 font-bold text-brand-text">{item.name}</td>
                    <td className="p-3 text-center">{item.quantity}</td>
                    <td className="p-3">{item.unit}</td>
                    <td className="p-3 text-brand-text-muted">{item.distributor}</td>
                    <td className="p-3 text-brand-text-muted">{item.supplier}</td>
                    <td className="p-3 text-center">{item.parLevel}</td>
                    <td className="p-3 text-center">{item.previousStock}</td>
                    <td className="p-3 text-right font-semibold">${item.cost.toFixed(2)}</td>
                    <td className="p-3 text-right font-semibold">${item.price.toFixed(2)}</td>
                </>
            )}
            <td className="p-3 text-center">
                <div className="flex items-center justify-center space-x-2">
                    {isEditing ? (
                        <button onClick={handleSave} className="p-1.5 rounded-full bg-green-500/20 backdrop-blur-sm border border-green-500/30 hover:bg-green-500/30 text-green-300"><CheckIcon className="w-5 h-5"/></button>
                    ) : (
                        <button onClick={() => { setIsEditing(true); setEditValues(toDraft(item)); }} className="p-1.5 rounded-full bg-brand-text/5 backdrop-blur-sm border border-brand-text/10 hover:bg-brand-accent/30 text-brand-accent hover:text-white"><PencilIcon className="w-5 h-5"/></button>
                    )}
                    <button onClick={() => onDelete(item.id)} className="p-1.5 rounded-full bg-red-500/20 backdrop-blur-sm border border-red-500/30 hover:bg-red-500/30 text-red-300">
                        <XIcon className="w-5 h-5" />
                    </button>
                </div>
            </td>
        </tr>
    );
};

type SortConfig = {
    key: keyof Omit<InventoryItem, 'id'> | null;
    direction: 'ascending' | 'descending';
};

// --- Main App Component ---
export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('theme');
        if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(prev => prev === 'dark' ? 'light' : 'dark');

  const [showWelcomePage, setShowWelcomePage] = useState(true);
  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    try {
      const saved = localStorage.getItem('inventory_beast_items');
      if (saved) return JSON.parse(saved);
    } catch {
      // Ignore corrupt localStorage entries
    }
    return [];
  });
  useEffect(() => {
    try {
      localStorage.setItem('inventory_beast_items', JSON.stringify(inventory));
    } catch {
      // Ignore quota errors
    }
  }, [inventory]);

  const [location, setLocation] = useState<string>(() => {
    try {
      return localStorage.getItem('inventory_beast_location') || 'New York, NY';
    } catch {
      // Storage may be unavailable
    }
    return 'New York, NY';
  });
  useEffect(() => {
    try {
      localStorage.setItem('inventory_beast_location', location);
    } catch {
      // Ignore quota errors
    }
  }, [location]);
  const [inputMode, setInputMode] = useState<InputMode>(InputMode.Text);
  const [leftPanelTab, setLeftPanelTab] = useState<'add' | 'tools'>('add');
  const [selectedTool, setSelectedTool] = useState<'inventoryAnalytics' | 'docAnalyze' | 'deepResearch' | 'imageAnalyze' | 'videoAnalyze' | 'audioTranscribe' | 'imageGenerator' | 'roadmap' | 'appSummary'>('inventoryAnalytics');
  const [textInput, setTextInput] = useState<string>('');
  const [inputFile, setInputFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<{ type: 'image' | 'pdf', content: string } | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingMessage, setLoadingMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [exportData, setExportData] = useState<{title: string, content: string} | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [isSmartSearchOpen, setIsSmartSearchOpen] = useState(false);
  const [selectedLLM, setSelectedLLM] = useState<'gemini-3.5-flash-lite' | 'gemini-helium' | 'gemini-4-neon' | 'gemini-4-carbon'>('gemini-helium');
  
  // Filtering and Reporting states
  const [searchTerm, setSearchTerm] = useState('');
  const [filters, setFilters] = useState({ unit: '', minPrice: '', maxPrice: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'name', direction: 'ascending' });
  const [distributorReport, setDistributorReport] = useState<{ distributor: string; items: InventoryItem[]; total: number } | null>(null);
  const [highlightLowStock, setHighlightLowStock] = useState(false);

  // Bulk Edit States
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [isBulkEditOpen, setIsBulkEditOpen] = useState(false);


  const fileInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<any>(null); // SpeechRecognition instance
  const speechToTextBuffer = useRef<string>(''); // Holds finalized transcript

  // --- Speech Recognition Setup ---
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.warn("Speech Recognition API is not supported in this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';
    recognition.onresult = (event: any) => {
      let interimTranscript = '';
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }
      if (finalTranscript) {
          speechToTextBuffer.current += finalTranscript.trim() + ' ';
      }
      setTextInput(speechToTextBuffer.current + interimTranscript);
    };
    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setError(`Speech error: ${event.error}. Please check microphone permissions.`);
      setIsRecording(false);
    };
    recognition.onend = () => {
      setIsRecording(false);
    };
    recognitionRef.current = recognition;
    return () => recognitionRef.current?.stop();
  }, []);

  const handleToggleRecording = () => {
    if (!recognitionRef.current) {
        setError("Speech recognition is not supported by your browser.");
        return;
    }
    if (isRecording) {
      recognitionRef.current.stop();
    } else {
      speechToTextBuffer.current = textInput.trim() ? textInput.trim() + ' ' : '';
      recognitionRef.current.start();
      setIsRecording(true);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const docExtensions = ['pdf', 'docx', 'xlsx', 'pptx', 'csv', 'txt'];
      if (file.type.startsWith('image/')) {
        setInputFile(file);
        setFilePreview({ type: 'image', content: URL.createObjectURL(file) });
      } else if (file.type === 'application/pdf' || docExtensions.includes(ext)) {
        setInputFile(file);
        setFilePreview({ type: 'pdf', content: file.name });
      } else {
        setError("Unsupported file type. Upload an image, PDF, DOCX, XLSX, PPTX, CSV, or TXT file.");
        clearFile();
      }
    }
  };

  const clearFile = () => {
    setInputFile(null);
    setFilePreview(null);
    if(fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async () => {
    setError(null);
    setIsLoading(true);
    try {
        let newItems: any[] = [];
        if (inputMode === InputMode.Text && textInput.trim()) {
            setLoadingMessage('Parsing your list...');
            newItems = await processTextInventory(textInput, location, selectedLLM);
        } else if (inputMode === InputMode.Image && inputFile) {
            setLoadingMessage('Analyzing your image...');
            newItems = await processImageInventory(inputFile, location, selectedLLM);
        } else if (inputMode === InputMode.Invoice && inputFile) {
            setLoadingMessage('Processing invoice...');
            const invoiceData = await processInvoiceImage(inputFile, selectedLLM);
            newItems = (Array.isArray(invoiceData?.items) ? invoiceData.items : []).map(item => ({ ...item, distributor: invoiceData.distributorName, supplier: invoiceData.distributorName }));
        }
        if (!Array.isArray(newItems)) newItems = [];
        
        const validatedItems = newItems
            .filter(item => item && item.name && typeof item.price === 'number' && item.price >= 0)
            .map(item => ({
                ...item,
                cost: item.price,
                supplier: item.supplier || '',
                distributor: item.distributor || 'Manual',
                id: crypto.randomUUID(),
                parLevel: '',
                previousStock: item.previousStock || ''
            }));
            
        setInventory(prev => [...prev, ...validatedItems]);
        // The typed list or the picked file is only cleared once something was added, so a miss can be retried.
        if (validatedItems.length > 0) {
            if (inputMode === InputMode.Text) setTextInput('');
            else clearFile();
        }
        const notice = addNotice(newItems.length, validatedItems.length);
        if (notice) setError(notice);

    } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred.');
    } finally {
        setIsLoading(false);
        setLoadingMessage('');
    }
  };

  const handleDeleteItem = (id: string) => {
    setInventory(prev => prev.filter(item => item.id !== id));
    setSelectedItems(prev => removeFromSelection(prev, id));
  };
  const handleClearAll = () => {
    if (inventory.length === 0) return;
    if (!window.confirm('Clear the whole inventory? This cannot be undone.')) return;
    setInventory([]);
    setSelectedItems(new Set());
  };
  const handleUpdateItem = (id: string, field: keyof Omit<InventoryItem, 'id'>, value: string | number) => {
    setInventory(prev => prev.map(item => item.id === id ? { ...item, [field]: value } : item));
  };

  const handleExport = async (format: ExportFormat) => {
    if (inventory.length === 0) {
        setError("Inventory is empty. Add items before exporting.");
        return;
    }
    setError(null);
    setIsLoading(true);
    setLoadingMessage(`Formatting for ${format}...`);
    try {
        const formattedData = await formatInventoryForExport(inventory, format);
        setExportData({title: `Exported Inventory (${format})`, content: formattedData});
    } catch(err) {
        setError(err instanceof Error ? err.message : 'Failed to export data.');
    } finally {
        setIsLoading(false);
    }
  }

  const handleFilterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFilters(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    const lowercasedValue = value.toLowerCase().trim();

    if (lowercasedValue.length > 4 && lowercasedValue.endsWith(' all')) {
        const distributorName = lowercasedValue.replace(/\s+all$/, '').trim();
        if (distributorName) {
            const reportItems = inventory.filter(item => 
                item.distributor?.toLowerCase().includes(distributorName)
            );

            if (reportItems.length > 0) {
                const totalValue = totalCents(reportItems.map(item => ({ perUnit: item.price, quantity: item.quantity }))) / 100;
                const canonicalDistributorName = reportItems[0].distributor || distributorName.charAt(0).toUpperCase() + distributorName.slice(1);
                
                setDistributorReport({
                    distributor: canonicalDistributorName,
                    items: reportItems,
                    total: totalValue
                });
                setSearchTerm(''); // Clear search term after triggering report.
                e.target.value = ''; // also clear the input field visually.
                return; 
            }
        }
    }
    setSearchTerm(value);
  };

  const handleClearFilters = () => {
      setFilters({ unit: '', minPrice: '', maxPrice: '' });
  };
  
  const isFilterActive = useMemo(() => {
    return filters.unit.trim() !== '' || filters.minPrice.trim() !== '' || filters.maxPrice.trim() !== '';
  }, [filters]);
  
  const requestSort = (key: keyof Omit<InventoryItem, 'id'>) => {
    let direction: 'ascending' | 'descending' = 'ascending';
    if (sortConfig.key === key && sortConfig.direction === 'ascending') {
        direction = 'descending';
    }
    setSortConfig({ key, direction });
  };

  const sortedAndFilteredInventory = useMemo(() => {
    const filtered = inventory.filter(item => {
        const nameMatch = item.name.toLowerCase().includes(searchTerm.toLowerCase());
        const unitMatch = filters.unit ? item.unit.toLowerCase().includes(filters.unit.toLowerCase()) : true;
        const minPriceMatch = filters.minPrice ? item.price >= parseFloat(filters.minPrice) : true;
        const maxPriceMatch = filters.maxPrice ? item.price <= parseFloat(filters.maxPrice) : true;
        return nameMatch && unitMatch && minPriceMatch && maxPriceMatch;
    });

    if (sortConfig.key) {
        filtered.sort((a, b) => {
            const aValue = a[sortConfig.key!];
            const bValue = b[sortConfig.key!];

            if (aValue === null || aValue === undefined) return 1;
            if (bValue === null || bValue === undefined) return -1;
            
            let comparison = 0;
            
            const numericKeys = ['price', 'cost', 'quantity', 'parLevel', 'previousStock'];

            if (numericKeys.includes(sortConfig.key!)) {
                const numA = parseFloat(String(aValue).replace(/[^0-9.-]+/g,"")) || 0;
                const numB = parseFloat(String(bValue).replace(/[^0-9.-]+/g,"")) || 0;
                comparison = numA - numB;
            } else {
                comparison = String(aValue).toLowerCase().localeCompare(String(bValue).toLowerCase());
            }

            return sortConfig.direction === 'ascending' ? comparison : -comparison;
        });
    }

    return filtered;
  }, [inventory, searchTerm, filters, sortConfig]);

  // --- Bulk Edit Handlers ---
  const handleSelectItem = (id: string) => {
    setSelectedItems(prev => {
        const newSelection = new Set(prev);
        if (newSelection.has(id)) {
            newSelection.delete(id);
        } else {
            newSelection.add(id);
        }
        return newSelection;
    });
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
        setSelectedItems(new Set(sortedAndFilteredInventory.map(item => item.id)));
    } else {
        setSelectedItems(new Set());
    }
  };

  const handleBulkUpdate = (updateData: BulkUpdateData) => {
    setInventory(prev => prev.map(item => {
        if (selectedItems.has(item.id)) {
            const updatedItem = { ...item };
            for (const key in updateData) {
                if (updateData[key as keyof BulkUpdateData] !== undefined) {
                    (updatedItem as any)[key] = updateData[key as keyof BulkUpdateData];
                }
            }
            return updatedItem;
        }
        return item;
    }));
    setIsBulkEditOpen(false);
    setSelectedItems(new Set());
  };

  const totalValueCents = totalCents(sortedAndFilteredInventory.map(item => ({ perUnit: item.cost, quantity: item.quantity })));

  const glassButtonBase = 'backdrop-blur-md border rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm hover:shadow-md';
  const glassInputBase = 'bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg focus:ring-2 focus:ring-brand-accent focus:border-brand-accent outline-none transition';


  const TabButton: React.FC<{active: boolean; onClick: () => void; children: React.ReactNode}> = ({ active, onClick, children}) => (
    <button onClick={onClick} className={`flex-1 px-2 py-2 text-sm font-bold flex items-center justify-center gap-2 transition-colors duration-200 ${active ? 'bg-brand-accent text-white' : 'bg-transparent text-brand-text-muted hover:bg-brand-text/5'}`}>
        {children}
    </button>
  );

  const ToolButton: React.FC<{active: boolean; onClick: () => void; children: React.ReactNode}> = ({ active, onClick, children}) => (
    <button onClick={onClick} className={`w-full px-3 py-2 text-sm font-bold flex items-center justify-start gap-3 rounded-lg transition-colors duration-200 ${active ? 'bg-brand-accent/20 text-brand-text' : 'bg-transparent text-brand-text-muted hover:bg-brand-text/10 hover:text-brand-text'}`}>
        {children}
    </button>
  );

  const SortableHeader: React.FC<{ sortKey: keyof Omit<InventoryItem, 'id'>, children: React.ReactNode, className?: string, isNumeric?: boolean }> = ({ sortKey, children, className }) => (
    <th className={`p-3 font-semibold ${className}`}>
        <button onClick={() => requestSort(sortKey)} className="flex items-center gap-1 hover:text-brand-accent transition-colors">
            {children}
            {sortConfig.key === sortKey && (
                sortConfig.direction === 'ascending' ? <ArrowUpIcon className="w-3 h-3"/> : <ArrowDownIcon className="w-3 h-3"/>
            )}
        </button>
    </th>
  );

  if (showWelcomePage) {
    return <WelcomePage onEnter={() => setShowWelcomePage(false)} />;
  }

  return (
    <div className="min-h-screen font-sans flex flex-col lg:flex-row relative">
      {isLoading && <Loader message={loadingMessage} />}
      {exportData && <Modal title={exportData.title} content={exportData.content} onClose={() => setExportData(null)} />}
      {distributorReport && <DistributorReportModal reportData={distributorReport} onClose={() => setDistributorReport(null)} />}
      {isBulkEditOpen && <BulkEditModal itemCount={selectedItems.size} onClose={() => setIsBulkEditOpen(false)} onUpdate={handleBulkUpdate} />}
      {isSmartSearchOpen && <SmartSearchModal inventory={inventory} onClose={() => setIsSmartSearchOpen(false)} />}
      
      <AIAssistant isOpen={isAssistantOpen} onClose={() => setIsAssistantOpen(false)} selectedLLM={selectedLLM} />
      
      {/* --- Floating AI Assistant Button --- */}
      {!isAssistantOpen && (
        <button onClick={() => setIsAssistantOpen(true)} className={`fixed bottom-6 right-6 z-40 w-16 h-16 rounded-full shadow-lg flex items-center justify-center text-white transition-transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-brand-accent/50 ${glassButtonBase} bg-brand-accent hover:bg-brand-accent-hover border-brand-accent-hover`}>
            <BotIcon className="w-8 h-8"/>
        </button>
      )}


      {/* --- Left Panel: Input --- */}
      <div className="w-full lg:w-1/3 p-4 md:p-6 bg-brand-surface/60 backdrop-blur-xl border-r border-brand-text/10 flex flex-col">
        <header className="mb-6 flex justify-between items-center w-full">
          <div className="text-left">
            <h1 className="text-3xl font-bold text-brand-text font-serif tracking-tight">AI Inventory Beast</h1>
            <p className="text-sm text-brand-text-muted">by: Captain Culinary</p>
          </div>
          <button 
            type="button" 
            onClick={toggleTheme} 
            className="p-2 bg-brand-text/5 hover:bg-brand-text/10 border border-brand-text/10 rounded-full transition-all duration-200 outline-none hover:scale-105"
            title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          >
            {theme === 'dark' ? (
              <SunIcon className="w-5 h-5 text-yellow-400" />
            ) : (
              <MoonIcon className="w-5 h-5 text-brand-accent" />
            )}
          </button>
        </header>
        
        <div className="mb-4 p-2 bg-black/20 rounded-lg flex items-center justify-between">
            <label className="text-sm font-medium text-brand-text-muted flex items-center gap-2">
                <SparklesIcon className="w-4 h-4 text-brand-accent"/>
                <span>AI Model</span>
            </label>
            <div className={`flex p-1 bg-brand-bg rounded-md ${glassButtonBase} border-brand-text/10 gap-0.5`}>
                <button onClick={() => setSelectedLLM('gemini-3.5-flash-lite')} className={`px-2 py-1 text-[10px] font-semibold rounded-md transition-colors ${selectedLLM === 'gemini-3.5-flash-lite' ? 'bg-brand-accent text-white' : 'text-brand-text-muted hover:bg-brand-text/10'}`} title="Fast">Lite</button>
                <button onClick={() => setSelectedLLM('gemini-helium')} className={`px-2 py-1 text-[10px] font-semibold rounded-md transition-colors ${selectedLLM === 'gemini-helium' ? 'bg-brand-accent text-white' : 'text-brand-text-muted hover:bg-brand-text/10'}`} title="General">Helium</button>
                <button onClick={() => setSelectedLLM('gemini-4-neon')} className={`px-2 py-1 text-[10px] font-semibold rounded-md transition-colors ${selectedLLM === 'gemini-4-neon' ? 'bg-brand-accent text-white' : 'text-brand-text-muted hover:bg-brand-text/10'}`} title="Complex">Neon</button>
                <button onClick={() => setSelectedLLM('gemini-4-carbon')} className={`px-2 py-1 text-[10px] font-semibold rounded-md transition-colors ${selectedLLM === 'gemini-4-carbon' ? 'bg-brand-accent text-white' : 'text-brand-text-muted hover:bg-brand-text/10'}`} title="Deep Reasoning">Carbon</button>
            </div>
        </div>

        {error && (
            <div className="bg-red-900/50 border border-red-500 text-red-200 p-3 rounded-lg mb-4 text-sm flex justify-between items-center">
                <span>{error}</span>
                <button onClick={() => setError(null)}><XIcon className="w-4 h-4" /></button>
            </div>
        )}

        <div className={`flex p-1 bg-black/20 rounded-lg mb-4 gap-1 ${glassButtonBase} border-brand-text/10`}>
            <TabButton active={leftPanelTab === 'add'} onClick={() => setLeftPanelTab('add')}><PencilIcon className="w-4 h-4"/> Add Items</TabButton>
            <TabButton active={leftPanelTab === 'tools'} onClick={() => setLeftPanelTab('tools')}><WandSparklesIcon className="w-4 h-4"/> AI Tools</TabButton>
        </div>

        {leftPanelTab === 'add' ? (
        <>
            <div className="mb-4">
                <label htmlFor="location" className="block text-sm font-medium text-brand-text-muted mb-1">Business Location</label>
                <input id="location" type="text" value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g., San Francisco, CA" className={`w-full text-brand-text px-3 py-2 ${glassInputBase}`}/>
            </div>

            <div className={`flex bg-black/20 rounded-lg p-1 mb-4 ${glassButtonBase} border-brand-text/10`}>
                <button onClick={() => setInputMode(InputMode.Text)} className={`w-1/3 py-2 text-sm font-semibold rounded-md flex items-center justify-center transition-colors ${inputMode === InputMode.Text ? `bg-brand-accent text-white` : 'text-brand-text-muted hover:bg-brand-text/10'}`}><PencilIcon className="w-5 h-5 mr-2" /> Type</button>
                <button onClick={() => setInputMode(InputMode.Image)} className={`w-1/3 py-2 text-sm font-semibold rounded-md flex items-center justify-center transition-colors ${inputMode === InputMode.Image ? `bg-brand-accent text-white` : 'text-brand-text-muted hover:bg-brand-text/10'}`}><CameraIcon className="w-5 h-5 mr-2" /> Image</button>
                <button onClick={() => setInputMode(InputMode.Invoice)} className={`w-1/3 py-2 text-sm font-semibold rounded-md flex items-center justify-center transition-colors ${inputMode === InputMode.Invoice ? `bg-brand-accent text-white` : 'text-brand-text-muted hover:bg-brand-text/10'}`}><DocumentTextIcon className="w-5 h-5 mr-2" /> Invoice</button>
            </div>

            <div className="flex-grow flex flex-col">
              {inputMode === InputMode.Text ? (
                <div className="flex flex-col flex-grow">
                    <textarea value={textInput} onChange={(e) => setTextInput(e.target.value)} placeholder="Start typing or use voice... e.g., '10 cases of Roma tomatoes, 5 dozen large eggs'" className={`flex-grow w-full p-3 resize-none placeholder:text-brand-text-muted/40 ${glassInputBase}`}/>
                    <button onClick={handleToggleRecording} disabled={recognitionRef.current === null} title={recognitionRef.current === null ? "Speech recognition not supported" : (isRecording ? "Stop voice input" : "Start voice input")} className={`mt-2 flex items-center justify-center p-2 transition-colors ${glassButtonBase} ${isRecording ? 'bg-red-500/30 border-red-500/40 text-white animate-pulse' : 'bg-brand-text/5 border-brand-text/10 hover:bg-brand-text/10 text-brand-text'}`}><MicrophoneIcon className="w-5 h-5 mr-2"/>{isRecording ? "Recording..." : "Add with Voice"}</button>
                </div>
              ) : (
                <div className="flex-grow flex flex-col items-center justify-center bg-black/20 border-2 border-dashed border-brand-text/20 rounded-lg p-4">
                    {filePreview ? (
                        <div className="relative w-full h-full">
                            {filePreview.type === 'image' ? (
                                <img src={filePreview.content} alt="Preview" className="w-full h-full object-contain rounded-md"/>
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full text-center text-brand-text">
                                    <DocumentArrowUpIcon className="w-16 h-16 text-brand-text-muted/70 mb-2" />
                                    <p className="font-semibold break-all">{filePreview.content}</p>
                                    <p className="text-xs text-brand-text-muted/70">PDF ready for processing</p>
                                </div>
                            )}
                            <button onClick={clearFile} className={`absolute top-2 right-2 p-1 rounded-full text-brand-text ${glassButtonBase} bg-black/30 border-brand-text/10 hover:bg-black/50`}><XIcon className="w-5 h-5"/></button>
                        </div>
                    ) : (
                        <>
                            <DocumentArrowUpIcon className="w-12 h-12 text-brand-text-muted/70 mb-2"/>
                            <p className="text-brand-text-muted text-center text-sm mb-2">
                                {inputMode === InputMode.Invoice ? "Upload an image or PDF of your invoice" : "Upload an image of your items"}
                            </p>
                            <button onClick={() => fileInputRef.current?.click()} className={`text-sm font-semibold py-1 px-3 ${glassButtonBase} bg-brand-accent text-white border-brand-accent-hover hover:bg-brand-accent-hover`}>Select File</button>
                            <input type="file" accept={inputMode === InputMode.Invoice ? "image/*,.pdf,.docx,.xlsx,.pptx,.csv,.txt" : "image/*"} ref={fileInputRef} onChange={handleFileChange} className="hidden" />
                        </>
                    )}
                </div>
              )}
            </div>
            <button onClick={handleSubmit} disabled={isLoading || (inputMode === InputMode.Text && !textInput.trim()) || (inputMode !== InputMode.Text && !inputFile)} className={`w-full mt-4 font-bold py-3 text-lg text-white ${glassButtonBase} bg-brand-accent border-brand-accent-hover hover:bg-brand-accent-hover`}>Add to Inventory</button>
        </>
        ) : (
            <div className='flex flex-col flex-grow min-h-0'>
                <div className="flex flex-col gap-2 mb-4">
                    <ToolButton active={selectedTool === 'inventoryAnalytics'} onClick={() => setSelectedTool('inventoryAnalytics')}><ChartBarIcon className="w-5 h-5"/> Inventory Analytics</ToolButton>
                    <ToolButton active={selectedTool === 'docAnalyze'} onClick={() => setSelectedTool('docAnalyze')}><DocumentTextIcon className="w-5 h-5"/> Docs &amp; Files</ToolButton>
                    <ToolButton active={selectedTool === 'deepResearch'} onClick={() => setSelectedTool('deepResearch')}><SparklesIcon className="w-5 h-5"/> Deep Research</ToolButton>
                    <ToolButton active={selectedTool === 'imageAnalyze'} onClick={() => setSelectedTool('imageAnalyze')}><PhotoIcon className="w-5 h-5"/> Image Analysis</ToolButton>
                    <ToolButton active={selectedTool === 'videoAnalyze'} onClick={() => setSelectedTool('videoAnalyze')}><VideoCameraIcon className="w-5 h-5"/> Video Analysis</ToolButton>
                    <ToolButton active={selectedTool === 'audioTranscribe'} onClick={() => setSelectedTool('audioTranscribe')}><MusicalNoteIcon className="w-5 h-5"/> Audio Transcription</ToolButton>
                    <ToolButton active={selectedTool === 'imageGenerator'} onClick={() => setSelectedTool('imageGenerator')}><SparklesIcon className="w-5 h-5"/> Image Generation</ToolButton>
                    <ToolButton active={selectedTool === 'roadmap'} onClick={() => setSelectedTool('roadmap')}><RocketLaunchIcon className="w-5 h-5"/> Future Roadmap</ToolButton>
                    <ToolButton active={selectedTool === 'appSummary'} onClick={() => setSelectedTool('appSummary')}><InformationCircleIcon className="w-5 h-5"/> Product Specs</ToolButton>
                </div>
                <div className="flex-grow min-h-0">
                    {
                        {
                            'inventoryAnalytics': <InventoryAnalytics inventory={inventory} selectedLLM={selectedLLM} />,
                            'docAnalyze': <DocumentAnalyzer />,
                            'deepResearch': <DeepResearch />,
                            'imageAnalyze': <ImageAnalyzer selectedLLM={selectedLLM} />,
                            'videoAnalyze': <VideoAnalyzer selectedLLM={selectedLLM} />,
                            'audioTranscribe': <AudioTranscriber selectedLLM={selectedLLM} />,
                            'imageGenerator': <ImageGenerator />,
                            'roadmap': <Roadmap />,
                            'appSummary': <AppSummary selectedLLM={selectedLLM} />,
                        }[selectedTool]
                    }
                </div>
            </div>
        )}
      </div>

      {/* --- Right Panel: Inventory List --- */}
      <main className="w-full lg:w-2/3 p-4 md:p-6 flex flex-col bg-brand-bg/40">
        <header className="flex flex-col md:flex-row justify-between md:items-center mb-4 pb-4 border-b border-brand-text/10 gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
                <h2 className="text-2xl font-bold font-serif">Current Inventory</h2>
                <p className="text-brand-text-muted">{sortedAndFilteredInventory.length} items</p>
            </div>
             <div className="flex items-center gap-2">
                <label htmlFor="highlight-toggle" className="text-sm font-medium text-brand-text-muted flex items-center gap-2 cursor-pointer select-none">
                    <BellIcon className="w-5 h-5" />
                    Highlight Low Stock
                </label>
                <button
                    type="button"
                    role="switch"
                    aria-checked={highlightLowStock}
                    id="highlight-toggle"
                    onClick={() => setHighlightLowStock(prev => !prev)}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-brand-accent focus:ring-offset-2 focus:ring-offset-brand-bg ${highlightLowStock ? 'bg-brand-accent' : 'bg-brand-text/20'}`}
                >
                    <span
                        aria-hidden="true"
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${highlightLowStock ? 'translate-x-5' : 'translate-x-0'}`}
                    />
                </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {selectedItems.size > 0 && (
                <button onClick={() => setIsBulkEditOpen(true)} className={`text-sm font-semibold py-1.5 px-4 ${glassButtonBase} bg-brand-blue text-white border-brand-blue/50 hover:bg-opacity-80`}>
                    Edit ({selectedItems.size})
                </button>
            )}
            <div className="relative max-sm:min-w-0">
                <input 
                    type="text" 
                    placeholder="Search name or '[distributor] all'"
                    value={searchTerm}
                    onChange={handleSearchChange}
                    className={`w-56 max-sm:max-w-full text-sm px-3 py-1.5 pr-8 ${glassInputBase}`}
                />
                {searchTerm && (
                    <button onClick={() => setSearchTerm('')} className="absolute inset-y-0 right-0 flex items-center pr-2 text-brand-text-muted hover:text-brand-text">
                        <XIcon className="w-4 h-4" />
                    </button>
                )}
            </div>
            <button onClick={() => setIsSmartSearchOpen(true)} title="Semantic & multimodal search" className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1 whitespace-nowrap ${glassButtonBase} bg-brand-accent/20 border-brand-accent/40 text-brand-text hover:bg-brand-accent/30`}>
                <SparklesIcon className="w-4 h-4 text-brand-accent" />
                Smart Match
            </button>
            <button onClick={() => setShowFilters(f => !f)} className={`p-2 ${glassButtonBase} bg-brand-text/5 border-brand-text/10 hover:bg-brand-text/10 ${isFilterActive ? 'text-brand-accent ring-1 ring-brand-accent' : 'text-brand-text'}`}>
                <FilterIcon className="w-5 h-5" />
            </button>
          </div>
          <div className="text-right">
             <p className="text-brand-text-muted text-sm">Total Value (Filtered)</p>
             <p className="text-3xl font-bold text-brand-text font-serif">${formatCents(totalValueCents)}</p>
          </div>
        </header>
        
        {showFilters && (
            <div className={`mb-4 p-4 rounded-lg ${glassInputBase} border-brand-text/10`}>
                <div className="flex flex-col sm:flex-row items-end gap-4">
                    <div className="flex-1 w-full">
                        <label className="text-xs text-brand-text-muted">Unit</label>
                        <input type="text" name="unit" value={filters.unit} onChange={handleFilterChange} placeholder="e.g., kg, case" className={`w-full text-sm px-3 py-1.5 ${glassInputBase}`}/>
                    </div>
                    <div className="flex-1 w-full">
                        <label className="text-xs text-brand-text-muted">Min Price</label>
                        <input type="number" name="minPrice" value={filters.minPrice} onChange={handleFilterChange} placeholder="$0.00" className={`w-full text-sm px-3 py-1.5 ${glassInputBase}`}/>
                    </div>
                    <div className="flex-1 w-full">
                        <label className="text-xs text-brand-text-muted">Max Price</label>
                        <input type="number" name="maxPrice" value={filters.maxPrice} onChange={handleFilterChange} placeholder="$100.00" className={`w-full text-sm px-3 py-1.5 ${glassInputBase}`}/>
                    </div>
                    <button onClick={handleClearFilters} className={`text-sm font-medium py-1.5 px-3 whitespace-nowrap ${glassButtonBase} bg-brand-text/5 border-brand-text/10 hover:bg-brand-text/10 text-brand-text`}>Clear</button>
                </div>
            </div>
        )}

        <div className="flex-grow overflow-y-auto bg-black/10 rounded-lg">
          {sortedAndFilteredInventory.length > 0 ? (
            <>
            {/* Mobile Card View */}
            <div className="lg:hidden flex flex-col gap-4 p-4">
                {sortedAndFilteredInventory.map(item => (
                     <div key={item.id} className={`${highlightLowStock && isBelowParLevel(item.quantity, item.parLevel) ? 'bg-red-900/40 border-l-4 border-l-red-500' : 'bg-brand-surface/60'} backdrop-blur-md border border-brand-text/10 rounded-lg p-4 shadow-sm`}>
                        <div className="flex justify-between items-start mb-2">
                             <div className="flex items-center gap-2">
                                 <input type="checkbox" checked={selectedItems.has(item.id)} onChange={() => handleSelectItem(item.id)} className="form-checkbox h-5 w-5 text-brand-accent bg-brand-surface border-brand-text-muted rounded focus:ring-brand-accent" />
                                 <h3 className="font-bold text-lg text-brand-text">{item.name}</h3>
                             </div>
                             <div className="flex items-center gap-1">
                                <button onClick={() => handleDeleteItem(item.id)} className="p-1.5 rounded-full bg-red-500/10 text-red-400"><XIcon className="w-4 h-4"/></button>
                             </div>
                        </div>
                        <div className="grid grid-cols-2 gap-y-2 text-sm text-brand-text-muted">
                            <div>Qty: <span className="text-brand-text font-semibold">{item.quantity} {item.unit}</span></div>
                            <div className="text-right">Cost: <span className="text-brand-text font-semibold">${item.cost.toFixed(2)}</span></div>
                            <div>Par: <span className="text-brand-text">{item.parLevel || '-'}</span></div>
                            <div className="text-right">Price: <span className="text-brand-text font-semibold">${item.price.toFixed(2)}</span></div>
                            <div className="col-span-2 text-xs pt-2 border-t border-brand-text/10 mt-1 flex justify-between">
                                <span>Dist: {item.distributor || 'N/A'}</span>
                                <span>Supp: {item.supplier || 'N/A'}</span>
                            </div>
                        </div>
                     </div>
                ))}
            </div>

            {/* Desktop Table View */}
            <table className="w-full text-left table-auto hidden lg:table">
              <thead>
                <tr className="border-b-2 border-brand-accent/30 text-sm text-brand-accent uppercase tracking-wider">
                  <th className="p-2 text-center">
                    <input type="checkbox" onChange={handleSelectAll} checked={selectedItems.size > 0 && selectedItems.size === sortedAndFilteredInventory.length} className="form-checkbox h-4 w-4 text-brand-accent bg-brand-surface border-brand-text-muted rounded focus:ring-brand-accent" />
                  </th>
                  <SortableHeader sortKey="name">Item</SortableHeader>
                  <SortableHeader sortKey="quantity" className="text-center">Qty</SortableHeader>
                  <SortableHeader sortKey="unit">Unit</SortableHeader>
                  <SortableHeader sortKey="distributor">Distributor</SortableHeader>
                  <SortableHeader sortKey="supplier">Supplier</SortableHeader>
                  <SortableHeader sortKey="parLevel" className="text-center">Par Level</SortableHeader>
                  <SortableHeader sortKey="previousStock" className="text-center">Prev. Stock</SortableHeader>
                  <SortableHeader sortKey="cost" className="text-right">Cost/Unit</SortableHeader>
                  <SortableHeader sortKey="price" className="text-right">Price/Unit</SortableHeader>
                  <th className="p-3 font-semibold text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedAndFilteredInventory.map(item => <InventoryItemRow key={item.id} item={item} onDelete={handleDeleteItem} onUpdate={handleUpdateItem} location={location} highlightLowStock={highlightLowStock} isSelected={selectedItems.has(item.id)} onSelect={handleSelectItem} />)}
              </tbody>
            </table>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center text-brand-text-muted/60">
                <ClipboardListIcon className="w-24 h-24 mb-4" />
                <h3 className="text-xl font-semibold text-brand-text font-serif">{inventory.length === 0 ? 'Your inventory is empty' : 'No inventory items match your filters'}</h3>
                <p>{inventory.length === 0 ? 'Add items to get started.' : 'Try adjusting your search or filter criteria.'}</p>
            </div>
          )}
        </div>
        
        <footer className="mt-4 pt-4 border-t border-brand-text/10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <span className="font-semibold">Export as:</span>
            <button onClick={() => handleExport(ExportFormat.CSV)} className={`text-sm font-medium py-1 px-3 ${glassButtonBase} bg-brand-text/5 border-brand-text/10 hover:bg-brand-text/10 text-brand-text`}>CSV</button>
            <button onClick={() => handleExport(ExportFormat.JSON)} className={`text-sm font-medium py-1 px-3 ${glassButtonBase} bg-brand-text/5 border-brand-text/10 hover:bg-brand-text/10 text-brand-text`}>JSON</button>
            <button onClick={() => handleExport(ExportFormat.List)} className={`text-sm font-medium py-1 px-3 ${glassButtonBase} bg-brand-text/5 border-brand-text/10 hover:bg-brand-text/10 text-brand-text`}>List</button>
          </div>
          <button onClick={handleClearAll} className={`font-bold py-2 px-4 w-full sm:w-auto ${glassButtonBase} bg-brand-accent border-brand-accent-hover hover:bg-brand-accent-hover text-white`}>Clear All</button>
        </footer>
      </main>
    </div>
  );
}
