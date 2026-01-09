import React from 'react';
import { ColorOption } from '../types';
import { Check } from 'lucide-react';

interface ColorPaletteProps {
  selectedColor: string;
  onColorSelect: (colorHex: string) => void;
}

const PREDEFINED_COLORS: ColorOption[] = [
  { name: 'Classic Blue', hex: '#0F4C81' },
  { name: 'Emerald Green', hex: '#50C878' },
  { name: 'Crimson Red', hex: '#DC143C' },
  { name: 'Mustard Yellow', hex: '#FFDB58' },
  { name: 'Charcoal Grey', hex: '#36454F' },
  { name: 'Blush Pink', hex: '#FFD1DC' },
  { name: 'Deep Purple', hex: '#36013F' },
  { name: 'Burnt Orange', hex: '#CC5500' },
  { name: 'Teal', hex: '#008080' },
  { name: 'Beige', hex: '#F5F5DC' },
];

export const ColorPalette: React.FC<ColorPaletteProps> = ({ selectedColor, onColorSelect }) => {
  
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <label className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Select Target Color</label>
        <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Custom</span>
            <input 
                type="color" 
                value={selectedColor}
                onChange={(e) => onColorSelect(e.target.value)}
                className="w-8 h-8 p-0 border-0 rounded-full cursor-pointer overflow-hidden shadow-sm"
            />
        </div>
      </div>
      
      <div className="grid grid-cols-5 gap-3">
        {PREDEFINED_COLORS.map((color) => {
            const isSelected = selectedColor.toLowerCase() === color.hex.toLowerCase();
            return (
                <button
                    key={color.hex}
                    onClick={() => onColorSelect(color.hex)}
                    className={`
                        w-10 h-10 rounded-full flex items-center justify-center shadow-sm transition-transform hover:scale-110
                        ${isSelected ? 'ring-2 ring-offset-2 ring-indigo-500 scale-110' : 'ring-1 ring-black/5'}
                    `}
                    style={{ backgroundColor: color.hex }}
                    title={color.name}
                >
                    {isSelected && <Check className={`w-5 h-5 ${['#F5F5DC', '#FFDB58', '#FFD1DC'].includes(color.hex) ? 'text-slate-800' : 'text-white'}`} />}
                </button>
            );
        })}
      </div>
    </div>
  );
};
