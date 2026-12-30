
import React, { useState } from 'react';
import { XIcon } from './icons';

export interface BulkUpdateData {
    distributor?: string;
    supplier?: string;
    parLevel?: string;
    cost?: number;
    price?: number;
    unit?: string;
}

interface BulkEditModalProps {
    itemCount: number;
    onClose: () => void;
    onUpdate: (updateData: BulkUpdateData) => void;
}

const BulkEditModal: React.FC<BulkEditModalProps> = ({ itemCount, onClose, onUpdate }) => {
    const [updateData, setUpdateData] = useState<BulkUpdateData>({});
    const [fieldsToUpdate, setFieldsToUpdate] = useState<Record<keyof BulkUpdateData, boolean>>({
        distributor: false,
        supplier: false,
        parLevel: false,
        cost: false,
        price: false,
        unit: false,
    });

    const handleFieldToggle = (field: keyof BulkUpdateData) => {
        setFieldsToUpdate(prev => ({ ...prev, [field]: !prev[field] }));
    };

    const handleInputChange = (field: keyof BulkUpdateData, value: string) => {
        const isNumeric = field === 'cost' || field === 'price';
        setUpdateData(prev => ({ ...prev, [field]: isNumeric ? parseFloat(value) || 0 : value }));
    };

    const handleSubmit = () => {
        const finalUpdateData: BulkUpdateData = {};
        for (const key in fieldsToUpdate) {
            const fieldKey = key as keyof BulkUpdateData;
            if (fieldsToUpdate[fieldKey]) {
                (finalUpdateData as any)[fieldKey] = updateData[fieldKey];
            }
        }
        onUpdate(finalUpdateData);
    };

    const glassInputBase = 'bg-black/20 backdrop-blur-sm border border-brand-text/20 rounded-lg focus:ring-2 focus:ring-brand-accent focus:border-brand-accent outline-none transition';
    const formRowClass = "flex items-center gap-3 p-3 bg-brand-bg/20 rounded-lg";
    const formInputClass = `w-full text-sm px-3 py-1.5 ${glassInputBase}`;
    const formCheckboxClass = "form-checkbox h-5 w-5 text-brand-accent bg-brand-surface border-brand-text-muted rounded focus:ring-brand-accent";

    return (
        <div className="fixed inset-0 bg-black bg-opacity-60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-brand-surface/80 backdrop-blur-xl border border-brand-text/10 rounded-lg shadow-2xl w-full max-w-lg flex flex-col">
                <div className="flex justify-between items-center p-4 border-b border-brand-text-muted/20">
                    <h2 className="text-xl font-bold text-brand-text">Bulk Edit {itemCount} Items</h2>
                    <button onClick={onClose} className="text-brand-text-muted hover:text-brand-text">
                        <XIcon className="w-6 h-6" />
                    </button>
                </div>

                <div className="p-6 space-y-4">
                    <p className="text-sm text-brand-text-muted">Select the fields you want to update for all selected items. Unchecked fields will not be changed.</p>
                    
                    <div className={formRowClass}>
                        <input type="checkbox" id="update_unit" checked={fieldsToUpdate.unit} onChange={() => handleFieldToggle('unit')} className={formCheckboxClass} />
                        <label htmlFor="update_unit" className="w-28 text-sm font-medium text-brand-text">Unit</label>
                        <input type="text" onChange={(e) => handleInputChange('unit', e.target.value)} disabled={!fieldsToUpdate.unit} className={`${formInputClass} ${!fieldsToUpdate.unit ? 'opacity-50' : ''}`} />
                    </div>

                    <div className={formRowClass}>
                        <input type="checkbox" id="update_dist" checked={fieldsToUpdate.distributor} onChange={() => handleFieldToggle('distributor')} className={formCheckboxClass} />
                        <label htmlFor="update_dist" className="w-28 text-sm font-medium text-brand-text">Distributor</label>
                        <input type="text" onChange={(e) => handleInputChange('distributor', e.target.value)} disabled={!fieldsToUpdate.distributor} className={`${formInputClass} ${!fieldsToUpdate.distributor ? 'opacity-50' : ''}`} />
                    </div>
                    
                    <div className={formRowClass}>
                        <input type="checkbox" id="update_supp" checked={fieldsToUpdate.supplier} onChange={() => handleFieldToggle('supplier')} className={formCheckboxClass} />
                        <label htmlFor="update_supp" className="w-28 text-sm font-medium text-brand-text">Supplier</label>
                        <input type="text" onChange={(e) => handleInputChange('supplier', e.target.value)} disabled={!fieldsToUpdate.supplier} className={`${formInputClass} ${!fieldsToUpdate.supplier ? 'opacity-50' : ''}`} />
                    </div>

                    <div className={formRowClass}>
                        <input type="checkbox" id="update_par" checked={fieldsToUpdate.parLevel} onChange={() => handleFieldToggle('parLevel')} className={formCheckboxClass} />
                        <label htmlFor="update_par" className="w-28 text-sm font-medium text-brand-text">Par Level</label>
                        <input type="text" onChange={(e) => handleInputChange('parLevel', e.target.value)} disabled={!fieldsToUpdate.parLevel} className={`${formInputClass} ${!fieldsToUpdate.parLevel ? 'opacity-50' : ''}`} />
                    </div>

                    <div className={formRowClass}>
                        <input type="checkbox" id="update_cost" checked={fieldsToUpdate.cost} onChange={() => handleFieldToggle('cost')} className={formCheckboxClass} />
                        <label htmlFor="update_cost" className="w-28 text-sm font-medium text-brand-text">Cost/Unit</label>
                        <input type="number" step="0.01" onChange={(e) => handleInputChange('cost', e.target.value)} disabled={!fieldsToUpdate.cost} className={`${formInputClass} ${!fieldsToUpdate.cost ? 'opacity-50' : ''}`} />
                    </div>

                    <div className={formRowClass}>
                        <input type="checkbox" id="update_price" checked={fieldsToUpdate.price} onChange={() => handleFieldToggle('price')} className={formCheckboxClass} />
                        <label htmlFor="update_price" className="w-28 text-sm font-medium text-brand-text">Price/Unit</label>
                        <input type="number" step="0.01" onChange={(e) => handleInputChange('price', e.target.value)} disabled={!fieldsToUpdate.price} className={`${formInputClass} ${!fieldsToUpdate.price ? 'opacity-50' : ''}`} />
                    </div>
                </div>

                <div className="p-4 border-t border-brand-text-muted/20 flex justify-end gap-3">
                    <button onClick={onClose} className="px-4 py-2 bg-brand-text/10 hover:bg-brand-text/20 border border-brand-text/20 text-brand-text font-semibold rounded-lg transition-colors duration-200">
                        Cancel
                    </button>
                    <button onClick={handleSubmit} className="px-4 py-2 bg-brand-accent hover:bg-brand-accent-hover border border-brand-accent-hover text-white font-semibold rounded-lg transition-colors duration-200">
                        Apply Changes
                    </button>
                </div>
            </div>
        </div>
    );
};

export default BulkEditModal;
