export interface FabricImage {
  file: File;
  previewUrl: string;
  base64: string;
  mimeType: string;
}

export interface ColorOption {
  name: string;
  hex: string;
}

export interface GroundingLink {
  title: string;
  uri: string;
}

export interface GeneratedResult {
  imageUrls?: string[];
  videoUrl?: string;
  textContent?: string; // For chat/analysis
  audioData?: string;   // For TTS
  groundingLinks?: GroundingLink[];
  colorName: string;    // Context label
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  audioUrl?: string;
  links?: GroundingLink[];
}

export interface Point {
  x: number;
  y: number;
}

export enum AppState {
  IDLE,
  UPLOADING,
  GENERATING,
  SUCCESS,
  ERROR
}

export type AppMode = 'recolor' | 'edit' | 'generate-image' | 'generate-video' | 'analyze' | 'chat';

export type ImageSize = '1K' | '2K' | '4K';
export type AspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
