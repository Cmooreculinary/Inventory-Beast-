
import React from 'react';
import { InventoryItem } from '../types';
import { XIcon } from './icons';
import { lineCents, formatCents } from '../lib/inventoryMath';

interface DistributorReportModalProps {
    reportData: {
        distributor: string;
        items: InventoryItem[];
        total: number;
    };
    onClose: () => void;
}

const DistributorReportModal: React.FC<DistributorReportModalProps> = ({ reportData, onClose }) => {
    const handlePrint = () => {
        window.print();
    };

    const today = new Date().toLocaleDateString(undefined, {
        year: 'numeric', month: 'long', day: 'numeric'
    });

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 backdrop-blur-sm flex items-center justify-center z-[60] p-4 print:p-0 print:bg-white">
            <style>
                {`
                    @media print {
                        body > *:not(.print-container) {
                            display: none;
                        }
                        .print-container, .print-container > div {
                            display: block !important;
                            position: absolute;
                            left: 0;
                            top: 0;
                            width: 100%;
                            height: 100%;
                            color: black;
                            background: white;
                            border: none;
                            box-shadow: none;
                            max-height: none;
                        }
                        .no-print {
                            display: none;
                        }
                        .print-only-text-black, .print-only-text-black * {
                            color: black !important;
                            background: white !important;
                        }
                    }
                `}
            </style>
            <div className="bg-brand-surface/90 backdrop-blur-xl border border-brand-text/10 rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col print-container">
                {/* Header */}
                <div className="flex justify-between items-center p-4 border-b border-brand-text-muted/20 no-print">
                    <h2 className="text-xl font-bold text-brand-text">Distributor Report</h2>
                    <button onClick={onClose} className="text-brand-text-muted hover:text-brand-text">
                        <XIcon className="w-6 h-6" />
                    </button>
                </div>

                {/* Report Content */}
                <div className="p-6 overflow-y-auto text-brand-text print-only-text-black">
                    <header className="mb-6 text-center">
                        <h1 className="text-3xl font-bold font-serif">{reportData.distributor}</h1>
                        <p className="text-lg">Inventory Order Summary</p>
                        <p className="text-sm text-brand-text-muted print-only-text-black">Generated on: {today}</p>
                    </header>
                    <table className="w-full text-left table-auto">
                        <thead>
                            <tr className="border-b-2 border-brand-accent/30 text-sm uppercase tracking-wider">
                                <th className="p-2 font-semibold">Item Name</th>
                                <th className="p-2 font-semibold text-center">Quantity</th>
                                <th className="p-2 font-semibold">Unit</th>
                                <th className="p-2 font-semibold text-right">Price/Unit</th>
                                <th className="p-2 font-semibold text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {reportData.items.map(item => (
                                <tr key={item.id} className="border-b border-brand-text-muted/10">
                                    <td className="p-2 font-bold">{item.name}</td>
                                    <td className="p-2 text-center">{item.quantity}</td>
                                    <td className="p-2">{item.unit}</td>
                                    <td className="p-2 text-right">${item.price.toFixed(2)}</td>
                                    <td className="p-2 text-right font-semibold">${formatCents(lineCents(item.price, item.quantity))}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot>
                            <tr className="border-t-2 border-brand-accent/30 font-bold text-lg">
                                <td colSpan={4} className="p-3 text-right">Grand Total</td>
                                <td className="p-3 text-right">${reportData.total.toFixed(2)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>

                {/* Footer */}
                <div className="p-4 mt-auto border-t border-brand-text-muted/20 flex justify-end gap-4 no-print">
                     <button onClick={onClose} className="px-4 py-2 bg-brand-text/10 hover:bg-brand-text/20 border border-brand-text/20 text-brand-text font-semibold rounded-lg transition-colors duration-200">
                        Close
                    </button>
                    <button onClick={handlePrint} className="px-4 py-2 bg-brand-accent hover:bg-brand-accent-hover border border-brand-accent-hover text-white font-semibold rounded-lg transition-colors duration-200">
                        Print Report
                    </button>
                </div>
            </div>
        </div>
    );
};

export default DistributorReportModal;
