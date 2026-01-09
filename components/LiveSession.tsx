import React, { useEffect, useRef, useState } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { Mic, MicOff, X, Activity } from 'lucide-react';

interface LiveSessionProps {
  onClose: () => void;
}

// Helper functions for audio encoding/decoding
function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function createBlob(data: Float32Array): { data: string, mimeType: string } {
  const l = data.length;
  const int16 = new Int16Array(l);
  for (let i = 0; i < l; i++) {
    int16[i] = data[i] * 32768;
  }
  return {
    data: encode(new Uint8Array(int16.buffer)),
    mimeType: 'audio/pcm;rate=16000',
  };
}

async function decodeAudioData(
    data: Uint8Array,
    ctx: AudioContext,
    sampleRate: number,
    numChannels: number,
  ): Promise<AudioBuffer> {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  
    for (let channel = 0; channel < numChannels; channel++) {
      const channelData = buffer.getChannelData(channel);
      for (let i = 0; i < frameCount; i++) {
        channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
      }
    }
    return buffer;
}

export const LiveSession: React.FC<LiveSessionProps> = ({ onClose }) => {
  const [status, setStatus] = useState<'connecting' | 'active' | 'error'>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const inputContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  
  useEffect(() => {
    let cleanup = () => {};

    const startSession = async () => {
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        // Setup Audio Contexts
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        const outputContext = new AudioContextClass({ sampleRate: 24000 });
        const inputContext = new AudioContextClass({ sampleRate: 16000 });
        audioContextRef.current = outputContext;
        inputContextRef.current = inputContext;
        
        const outputNode = outputContext.createGain();
        outputNode.connect(outputContext.destination);

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        const sessionPromise = ai.live.connect({
            model: 'gemini-2.5-flash-native-audio-preview-12-2025',
            callbacks: {
                onopen: () => {
                    setStatus('active');
                    // Setup Input Stream
                    const source = inputContext.createMediaStreamSource(stream);
                    const scriptProcessor = inputContext.createScriptProcessor(4096, 1, 1);
                    scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                        if (isMuted) return;
                        const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                        const pcmBlob = createBlob(inputData);
                        sessionPromise.then((session) => {
                            session.sendRealtimeInput({ media: pcmBlob });
                        });
                    };
                    source.connect(scriptProcessor);
                    scriptProcessor.connect(inputContext.destination);
                },
                onmessage: async (message: LiveServerMessage) => {
                    const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
                    if (base64Audio) {
                        const audioBuffer = await decodeAudioData(
                            decode(base64Audio),
                            outputContext,
                            24000,
                            1
                        );
                        
                        // Schedule playback
                        const source = outputContext.createBufferSource();
                        source.buffer = audioBuffer;
                        source.connect(outputNode);
                        
                        const currentTime = outputContext.currentTime;
                        if (nextStartTimeRef.current < currentTime) {
                            nextStartTimeRef.current = currentTime;
                        }
                        
                        source.start(nextStartTimeRef.current);
                        nextStartTimeRef.current += audioBuffer.duration;
                        
                        source.addEventListener('ended', () => {
                           sourcesRef.current.delete(source);
                        });
                        sourcesRef.current.add(source);
                    }

                    if (message.serverContent?.interrupted) {
                        sourcesRef.current.forEach(s => {
                            try { s.stop(); } catch(e){}
                        });
                        sourcesRef.current.clear();
                        nextStartTimeRef.current = 0;
                    }
                },
                onclose: () => {
                    console.log("Live session closed");
                },
                onerror: (e) => {
                    console.error("Live session error", e);
                    setStatus('error');
                }
            },
            config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } }
                }
            }
        });
        
        // Cleanup function
        cleanup = () => {
            sessionPromise.then(session => session.close());
            stream.getTracks().forEach(track => track.stop());
            outputContext.close();
            inputContext.close();
        };

      } catch (err) {
        console.error("Failed to start live session", err);
        setStatus('error');
      }
    };

    startSession();

    return () => cleanup();
  }, []); // Run once on mount

  // Allow mute toggling ref check
  const toggleMute = () => setIsMuted(prev => !prev);

  return (
    <div className="fixed inset-0 z-50 bg-indigo-900/95 backdrop-blur-md flex flex-col items-center justify-center text-white">
      <button onClick={onClose} className="absolute top-6 right-6 p-2 bg-white/10 rounded-full hover:bg-white/20">
        <X className="w-6 h-6" />
      </button>

      <div className="flex flex-col items-center gap-8 animate-in fade-in zoom-in duration-300">
        <div className="relative">
          <div className={`w-32 h-32 rounded-full flex items-center justify-center border-4 ${status === 'active' ? 'border-indigo-400 animate-pulse' : 'border-slate-500'}`}>
             {status === 'active' ? <Activity className="w-16 h-16" /> : <div className="w-16 h-16 rounded-full bg-slate-500/50" />}
          </div>
          {status === 'active' && (
              <div className="absolute inset-0 rounded-full bg-indigo-500/20 animate-ping"></div>
          )}
        </div>
        
        <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold">Gemini Live</h2>
            <p className="text-indigo-200">
                {status === 'connecting' ? 'Connecting...' : status === 'error' ? 'Connection Error' : 'Listening...'}
            </p>
        </div>

        <div className="flex gap-4">
            <button 
                onClick={toggleMute}
                className={`p-4 rounded-full transition-all ${isMuted ? 'bg-red-500 hover:bg-red-600' : 'bg-white text-indigo-900 hover:bg-indigo-50'}`}
            >
                {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>
            <button 
                onClick={onClose}
                className="p-4 rounded-full bg-red-500/20 border border-red-500 hover:bg-red-500/40 text-red-100"
            >
                <span className="font-semibold px-2">End Session</span>
            </button>
        </div>
      </div>
    </div>
  );
};
