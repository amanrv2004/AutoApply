import { createWorker } from 'tesseract.js';

/**
 * OCR fallback using Tesseract.js for screenshots/images when Gemini Vision is
 * unavailable or returns sparse text.
 */
export async function extractTextWithOCR(imageInput) {
  let worker;
  try {
    if (!imageInput) {
      return { text: '', confidence: 0, method: 'ocr', error: 'No image input provided' };
    }
    worker = await createWorker('eng');
    const {
      data: { text, confidence },
    } = await worker.recognize(imageInput);
    return {
      text: String(text || '').trim(),
      confidence: typeof confidence === 'number' ? confidence : 0,
      method: 'ocr',
    };
  } catch (err) {
    console.warn('[OCR] Tesseract extraction failed:', err?.message || err);
    return { text: '', confidence: 0, method: 'ocr', error: err?.message || 'OCR failed' };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
