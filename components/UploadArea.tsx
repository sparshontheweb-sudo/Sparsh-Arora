import React, { useRef, useState, useEffect } from 'react';
import { Upload, Image as ImageIcon, Crosshair, FileImage } from 'lucide-react';
import { Point } from '../types';

interface UploadAreaProps {
  onImageSelected: (file: File) => void;
  selectedImagePreview: string | null;
  isSmartPicking?: boolean;
  onSmartPick?: (point: Point) => void;
  selectedPoint?: Point | null;
}

export const UploadArea: React.FC<UploadAreaProps> = ({ 
  onImageSelected, 
  selectedImagePreview, 
  isSmartPicking = false,
  onSmartPick,
  selectedPoint
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [imageError, setImageError] = useState(false);

  // Reset error state when preview changes
  useEffect(() => {
    setImageError(false);
  }, [selectedImagePreview]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files[0]) {
      onImageSelected(event.target.files[0]);
    }
    // Reset the input so the same file can be selected again if needed
    if (fileInputRef.current) {
        fileInputRef.current.value = '';
    }
  };

  const handleDivClick = () => {
    if (!isSmartPicking) {
      fileInputRef.current?.click();
    }
  };

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (imageError) return; // Disable smart pick on placeholder

    if (isSmartPicking && onSmartPick && imageRef.current) {
      e.stopPropagation();
      const rect = imageRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
      onSmartPick({ x, y });
    } else {
      handleDivClick();
    }
  };

  return (
    <div className="w-full">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*, .heic"
        className="hidden"
      />
      
      {!selectedImagePreview ? (
        <div 
          onClick={handleDivClick}
          className="border-2 border-dashed border-slate-300 rounded-2xl p-12 flex flex-col items-center justify-center cursor-pointer hover:border-indigo-500 hover:bg-slate-50 transition-all duration-300 group h-80"
        >
          <div className="bg-slate-100 p-4 rounded-full mb-4 group-hover:bg-indigo-100 transition-colors">
            <Upload className="w-8 h-8 text-slate-500 group-hover:text-indigo-600" />
          </div>
          <p className="text-lg font-medium text-slate-700">Upload Fabric Image</p>
          <p className="text-sm text-slate-400 mt-2">Click to select a JPEG, PNG or HEIC file</p>
        </div>
      ) : (
        <div 
          onClick={handleImageClick}
          className={`relative rounded-2xl overflow-hidden shadow-md h-80 bg-slate-100 group ${isSmartPicking && !imageError ? 'cursor-crosshair ring-2 ring-indigo-500' : 'cursor-pointer'}`}
        >
          {imageError ? (
              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-500">
                  <FileImage className="w-12 h-12 mb-2 text-slate-400" />
                  <p className="font-medium text-sm">Preview Unavailable</p>
                  <p className="text-xs text-slate-400 mt-1">Smart Picker disabled for this format</p>
                  {!isSmartPicking && (
                    <div className="mt-4 bg-white text-slate-900 px-4 py-2 rounded-full font-medium flex items-center gap-2 text-sm shadow-sm border border-slate-200">
                        <ImageIcon className="w-4 h-4" /> Change Image
                    </div>
                  )}
              </div>
          ) : (
            <>
                <img 
                    ref={imageRef}
                    src={selectedImagePreview} 
                    alt="Original Fabric" 
                    className="w-full h-full object-contain"
                    onError={() => setImageError(true)}
                />
                
                {selectedPoint && (
                    <div 
                    className="absolute w-6 h-6 -ml-3 -mt-3 border-2 border-white bg-indigo-600/50 rounded-full flex items-center justify-center shadow-lg pointer-events-none animate-pulse"
                    style={{ left: `${selectedPoint.x}%`, top: `${selectedPoint.y}%` }}
                    >
                    <div className="w-1.5 h-1.5 bg-white rounded-full" />
                    </div>
                )}

                {!isSmartPicking && (
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                    <span className="bg-white text-slate-900 px-4 py-2 rounded-full font-medium flex items-center gap-2">
                        <ImageIcon className="w-4 h-4" /> Change Image
                    </span>
                    </div>
                )}
                
                {isSmartPicking && !selectedPoint && (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-black/70 backdrop-blur text-white px-4 py-2 rounded-full text-xs font-medium pointer-events-none flex items-center gap-2">
                        <Crosshair className="w-4 h-4" /> Tap garment to select
                    </div>
                )}
            </>
          )}
        </div>
      )}
    </div>
  );
};