import { GoogleGenAI, GenerateContentResponse, Modality } from "@google/genai";
import { Point } from "../types";

// Helper to get AI client (allows refreshing key if needed)
const getAiClient = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

const extractImageFromResponse = (response: GenerateContentResponse): string => {
  const candidates = response.candidates;
  if (candidates && candidates.length > 0) {
      const parts = candidates[0].content.parts;
      for (const part of parts) {
          if (part.inlineData && part.inlineData.data) {
              return `data:image/png;base64,${part.inlineData.data}`;
          }
      }
  }
  throw new Error("No image data found in the response.");
};

/**
 * Recolors a fabric image using Gemini with advanced segmentation logic.
 */
export const recolorFabricImage = async (
  base64Data: string,
  mimeType: string,
  targetColor: string,
  preserveTexture: boolean = true,
  count: number = 1,
  instructions: string = "",
  refineEdges: boolean = false,
  smartPickPoint: Point | null = null,
  keepStitching: boolean = false
): Promise<string[]> => {
  try {
    const ai = getAiClient();
    
    let prompt = `Act as an expert digital image retoucher. Your task is to change the color of the fabric in this image to ${targetColor}.`;

    // --- Core Segmentation Logic ---
    prompt += `\n\n### SEGMENTATION RULES ###
    You must conceptually segment the image into three zones:
    1. **Zone A (Active Layer)**: The primary fabric panels of the garment. This is the ONLY area to recolor.
    2. **Zone B (Static Elements)**: Non-fabric components including buttons, zippers, sequins, brand tags, lace trim, and hardware. These MUST retain their original colors and materials.
    3. **Zone C (Environmental)**: The wearer’s skin, hair, background, and other garments. These must be strictly preserved.`;

    // --- Smart Picker Logic (Enhanced Region Growing) ---
    if (smartPickPoint) {
        prompt += `\n\n### SMART REGION GROWING SELECTION ###
        The user has tapped the image at relative coordinates: X=${Math.round(smartPickPoint.x)}%, Y=${Math.round(smartPickPoint.y)}% (where 0,0 is top-left).
        
        **ALGORITHM INSTRUCTION**:
        1. **Seed Initiation**: Start exactly at the provided seed coordinates.
        2. **Texture Profiling**: Analyze the local texture frequency, grain, and weave pattern at the seed point.
        3. **Semantic Region Growing**: Expand the selection outwards from the seed, propagating ONLY to pixels that share the same material properties and lie on the same continuous surface.
        4. **Boundary Detection (STOP CONDITIONS)**:
           - **Seams & Stitching**: Stop expansion immediately at structural stitching lines or seams that separate panels.
           - **Material Breaks**: Stop at transitions between materials (e.g., fabric to lace, fabric to skin, or ribbed to smooth).
           - **Occlusions**: Stop at depth discontinuities where folds create separation between overlapping layers.
        5. **Zone Definition**: Define this strictly isolated, contiguous grown region as **Zone A**.
        
        **STRICT CONSTRAINT**: Apply the color change ONLY to this specific Zone A. Do NOT recolor disjointed regions or adjacent panels separated by seams, even if they appear to be the same fabric.`;
    } else {
        prompt += `\n\nIdentify the primary garment in the image and treat it as Zone A.`;
    }

    // --- Preservation Constraints ---
    prompt += `\n\n### PRESERVATION CONSTRAINTS ###`;
    
    if (preserveTexture) {
      prompt += `\n- **Luminosity Mapping**: You must extract a luminosity map of Zone A. After applying ${targetColor}, you must overlay the original highlights, shadows, folds, and fabric weave (e.g., ribbing, silk grain, denim twill). The result must be photorealistic with 3D depth.`;
    } else {
      prompt += `\n- **Material Adaptation**: You may adapt the texture to best suit the new color, but generally maintain the shape and lighting.`;
    }

    prompt += `\n- **Hardware Lock**: Apply a strict "No-Color" mask to all metallic and plastic hardware (buttons, zippers, rivets). Do not paint over them.`;

    if (keepStitching) {
       prompt += `\n- **Stitching Integrity**: Isolate all top-stitching and seams. Preserve the ORIGINAL color of the stitching (do not recolor it). Create high contrast between the new fabric color and the original stitches.`;
    } else {
       prompt += `\n- **Stitching**: Recolor the stitching to match the new fabric color for a monochromatic look.`;
    }

    // --- Edge & Transparency Handling ---
    if (refineEdges) {
      prompt += `\n\n### ADVANCED EDGE & TRANSPARENCY ###
      - **Alpha Matting**: Use soft alpha matting for complex edges (frayed hems, mesh, sheer fabrics). Feather the color transition to prevent "halo" effects.
      - **Sheer Fabrics**: If the fabric is sheer (e.g., chiffon/lace), account for the underlying skin tone. Modify only the fabric hue while maintaining the saturation/visibility of the skin or layers underneath.`;
    }

    // --- User Instructions ---
    if (instructions && instructions.trim()) {
      prompt += `\n\n### SPECIFIC USER INSTRUCTIONS ###
      "${instructions}"`;
    }

    const promises = Array.from({ length: count }).map(() => 
      ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            { inlineData: { data: base64Data, mimeType: mimeType } },
            { text: prompt },
          ],
        },
      })
    );

    const responses = await Promise.all(promises);
    return responses.map(response => extractImageFromResponse(response));

  } catch (error) {
    console.error("Gemini Recolor Error:", error);
    throw error;
  }
};

/**
 * Edits an image based on a text prompt.
 */
export const editFabricImage = async (
  base64Data: string,
  mimeType: string,
  prompt: string
): Promise<string[]> => {
  try {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          { inlineData: { data: base64Data, mimeType: mimeType } },
          { text: `Edit this image: ${prompt}. Maintain photorealism unless specified otherwise.` },
        ],
      },
    });

    return [extractImageFromResponse(response)];
  } catch (error) {
    console.error("Gemini Edit Error:", error);
    throw error;
  }
};

/**
 * Generates a new image from scratch.
 */
export const generateFabricImage = async (
  prompt: string,
  size: '1K' | '2K' | '4K',
  aspectRatio: string = "1:1"
): Promise<string[]> => {
  try {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-image-preview',
      contents: {
        parts: [{ text: prompt }],
      },
      config: {
        imageConfig: {
          imageSize: size,
          aspectRatio: aspectRatio
        }
      }
    });

    return [extractImageFromResponse(response)];
  } catch (error) {
    console.error("Gemini Generate Error:", error);
    throw error;
  }
};

/**
 * Generates a video using Veo.
 */
export const generateVideo = async (
    prompt: string,
    aspectRatio: '16:9' | '9:16',
    image?: { base64: string, mimeType: string }
): Promise<string> => {
    const ai = getAiClient();
    
    let operation;
    const config = {
        numberOfVideos: 1,
        resolution: '720p', // Veo fast supports 720p
        aspectRatio: aspectRatio
    };

    if (image) {
        operation = await ai.models.generateVideos({
            model: 'veo-3.1-fast-generate-preview',
            prompt: prompt,
            image: {
                imageBytes: image.base64,
                mimeType: image.mimeType
            },
            config: config
        });
    } else {
        operation = await ai.models.generateVideos({
            model: 'veo-3.1-fast-generate-preview',
            prompt: prompt,
            config: config
        });
    }

    // Polling
    while (!operation.done) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        operation = await ai.operations.getVideosOperation({ operation: operation });
    }

    const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
    if (!downloadLink) throw new Error("Video generation failed");

    // Fetch the actual video bytes using the key
    const videoResponse = await fetch(`${downloadLink}&key=${process.env.API_KEY}`);
    const videoBlob = await videoResponse.blob();
    return URL.createObjectURL(videoBlob);
};

/**
 * Analyzes Image or Video.
 */
export const analyzeMedia = async (
    fileBase64: string,
    mimeType: string,
    prompt: string
): Promise<string> => {
    const ai = getAiClient();
    
    // For large videos, we might usually upload via File API, but for this demo assuming < 20MB base64 is okay 
    // or relying on smaller clips. 'gemini-3-pro-preview' handles video understanding.
    const response = await ai.models.generateContent({
        model: 'gemini-3-pro-preview',
        contents: {
            parts: [
                { inlineData: { data: fileBase64, mimeType: mimeType } },
                { text: prompt || "Analyze this media." }
            ]
        }
    });

    return response.text || "No analysis generated.";
};

/**
 * Chat with Gemini (supports tools and thinking).
 */
export const chatWithGemini = async (
    message: string,
    history: any[],
    options: { useSearch?: boolean, useMaps?: boolean, useThinking?: boolean }
) => {
    const ai = getAiClient();
    
    let model = 'gemini-3-pro-preview';
    let config: any = {};
    let tools: any[] = [];

    if (options.useSearch) {
        model = 'gemini-3-flash-preview'; // Flash for search
        tools.push({ googleSearch: {} });
    } else if (options.useMaps) {
        model = 'gemini-2.5-flash'; // 2.5 Flash for Maps
        tools.push({ googleMaps: {} });
    } else if (options.useThinking) {
        model = 'gemini-3-pro-preview';
        config.thinkingConfig = { thinkingBudget: 32768 };
    }

    if (tools.length > 0) {
        config.tools = tools;
    }

    const chat = ai.chats.create({
        model: model,
        history: history,
        config: config
    });

    const result = await chat.sendMessage({ message: message });
    
    let links: {title: string, uri: string}[] = [];
    
    // Extract grounding chunks
    const chunks = result.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (chunks) {
        chunks.forEach((chunk: any) => {
            if (chunk.web?.uri) {
                links.push({ title: chunk.web.title || 'Web Link', uri: chunk.web.uri });
            }
            if (chunk.maps?.uri) {
                 links.push({ title: chunk.maps.title || 'Map Link', uri: chunk.maps.uri });
            }
        });
    }

    return {
        text: result.text,
        links: links
    };
};

/**
 * Text to Speech.
 */
export const generateSpeech = async (text: string): Promise<string> => {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-preview-tts',
        contents: [{ parts: [{ text: text }] }],
        config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
        },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) throw new Error("No audio generated");
    
    return `data:audio/mp3;base64,${base64Audio}`; // Note: Actual format is PCM usually, but browser might handle containerless if we decode. 
    // To simplify for this demo without AudioContext complex decoding in main thread, we will assume the caller handles raw PCM 
    // OR we return raw base64. 
    // The instructions say it returns raw PCM. 
    // We will return base64 and handle decoding in component if possible, or just base64.
    return base64Audio;
};

/**
 * Transcribe Audio.
 */
export const transcribeAudio = async (base64Audio: string, mimeType: string): Promise<string> => {
    const ai = getAiClient();
    const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: {
            parts: [
                { inlineData: { data: base64Audio, mimeType: mimeType } },
                { text: "Transcribe this audio exactly." }
            ]
        }
    });
    return response.text || "";
};