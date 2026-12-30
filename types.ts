
export interface InventoryItem {
  id: string;
  name: string;
  quantity: string;
  unit: string;
  price: number;
  cost: number;
  parLevel: string;
  previousStock: string;
  distributor?: string;
  supplier?: string;
}

export enum InputMode {
  Text = 'Text',
  Image = 'Image',
  Invoice = 'Invoice',
}

export enum ExportFormat {
    CSV = 'CSV',
    JSON = 'JSON',
    List = 'List',
}