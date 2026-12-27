import path from 'node:path';
import { env, isGeminiConfigured } from '../config/env.js';
import { resolveSafeStoragePath } from '../utils/fileValidation.js';
import { extractEmailsFromText, detectApplicationPortal, isValidEmail } from '../utils/email.js';
import { extractTextFromDocument, extractTextFromBuffer } from './fileParserService.js';
import { extractTextWithOCR } from './ocrService.js';
import {
  analyzeJobSourcesWithGemini,
  extractRecruiterFromImagesWithGemini,
  parseResumeWithGemini,
  matchJobAndResumeWithGemini,
  generateEmailWithGemini,
} from './geminiService.js';

function dedupeStrings(arr = []) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/**
 * Step 1-6: Process uploaded JD documents & screenshots into structured Job data.
 * Always extracts document text locally (PDF/DOCX/TXT) and runs OCR fallback on images;
 * uses Gemini Vision & structured output when GEMINI_API_KEY is configured.
 */
export async function runJobExtractionPipeline(jobDoc) {
  const documentTexts = [];
  const imageFiles = [];
  const ocrTexts = [];

  for (const src of jobDoc.sourceFiles) {
    const filePath = resolveSafeStoragePath(src.storageReference, env.uploadDir);
    if (src.fileKind === 'document') {
      const parsed = await extractTextFromDocument(
        filePath,
        src.originalFilename,
        src.mimeType
      );
      src.extractedText = parsed.text;
      src.extractionMethod = parsed.method;
      if (parsed.text) {
        documentTexts.push(`--- Source: ${src.originalFilename} ---\n${parsed.text}`);
      }
    } else {
      imageFiles.push({
        filePath,
        mimeType: src.mimeType,
        originalFilename: src.originalFilename,
        srcRef: src,
      });
    }
  }

  const pastedText = String(jobDoc.rawCombinedText || jobDoc.jobDescription || '').trim();
  const textPartsForAI = [
    ...(pastedText ? [`--- Pasted Job Description ---\n${pastedText}`] : []),
    ...documentTexts,
  ];

  let geminiResult = null;
  let aiStatus = 'completed';
  let aiWarning = null;

  if (isGeminiConfigured()) {
    try {
      geminiResult = await analyzeJobSourcesWithGemini({
        combinedText: textPartsForAI.join('\n\n'),
        imageFiles,
      });
      for (const img of imageFiles) {
        img.srcRef.extractionMethod = 'gemini-vision';
      }
    } catch (err) {
      aiStatus = 'fallback';
      aiWarning = err?.message || 'Gemini Vision analysis failed; fell back to local parsing/OCR.';
    }
  } else {
    aiStatus = 'not_configured';
    aiWarning =
      'GEMINI_API_KEY is not configured. Local document extraction and OCR were run, but AI structured extraction requires a Gemini API key.';
  }

  // Run OCR fallback for screenshots when Gemini wasn't used or returned empty image text
  if (imageFiles.length > 0 && (!geminiResult || !geminiResult.rawImageText)) {
    for (const img of imageFiles) {
      const ocr = await extractTextWithOCR(img.filePath);
      if (ocr.text) {
        ocrTexts.push(`--- Screenshot OCR: ${img.originalFilename} ---\n${ocr.text}`);
        img.srcRef.extractedText = ocr.text;
      }
      if (!geminiResult) {
        img.srcRef.extractionMethod = 'ocr';
      }
    }
  }

  const combinedRaw = [
    pastedText ? `--- Pasted Job Description ---\n${pastedText}` : '',
    ...documentTexts,
    ...ocrTexts,
    geminiResult?.rawImageText ? `--- Screenshot Text ---\n${geminiResult.rawImageText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const emailsInText = extractEmailsFromText(combinedRaw);
  const aiHrEmail =
    geminiResult?.hrEmail && isValidEmail(geminiResult.hrEmail.trim())
      ? geminiResult.hrEmail.trim().toLowerCase()
      : '';
  const aiDetectedEmails = (geminiResult?.detectedEmails || [])
    .map((e) => String(e || '').trim().toLowerCase())
    .filter((e) => isValidEmail(e));
  const allDetectedEmails = dedupeStrings([
    ...(aiHrEmail ? [aiHrEmail] : []),
    ...aiDetectedEmails,
    ...emailsInText,
  ]);
  const portalInfo = detectApplicationPortal(combinedRaw);

  if (geminiResult) {
    jobDoc.companyName = geminiResult.companyName || 'Unavailable';
    jobDoc.jobTitle = geminiResult.jobTitle || 'Unavailable';
    jobDoc.jobDescription = geminiResult.jobDescription || combinedRaw.slice(0, 12000);
    jobDoc.requiredSkills = dedupeStrings(geminiResult.requiredSkills);
    jobDoc.requiredSoftSkills = dedupeStrings(geminiResult.requiredSoftSkills);
    jobDoc.educationalQualifications = geminiResult.educationalQualifications || 'Unavailable';
    jobDoc.experienceRequirements = geminiResult.experienceRequirements || 'Unavailable';
    jobDoc.jobResponsibilities = dedupeStrings(geminiResult.jobResponsibilities);
    jobDoc.employmentType = geminiResult.employmentType || 'Unavailable';
    jobDoc.jobLocation = geminiResult.jobLocation || 'Unavailable';
    jobDoc.salary = geminiResult.salary || 'Unavailable';
    jobDoc.applicationInstructions = geminiResult.applicationInstructions || 'Unavailable';
    jobDoc.hrName =
      geminiResult.hrName && geminiResult.hrName.toLowerCase() !== 'unavailable'
        ? geminiResult.hrName.trim()
        : '';
    jobDoc.hrEmail = aiHrEmail || allDetectedEmails[0] || '';
    jobDoc.applicationDeadline = geminiResult.applicationDeadline || 'Unavailable';
    jobDoc.isPortalOnly = Boolean(
      (geminiResult.isPortalOnly || portalInfo.isPortalOnly) && allDetectedEmails.length === 0
    );
    jobDoc.portalUrls = dedupeStrings([...(geminiResult.portalUrls || []), ...portalInfo.portalUrls]);
    jobDoc.analyzedByAI = true;
  } else {
    jobDoc.jobDescription = combinedRaw.slice(0, 12000);
    jobDoc.hrEmail = isValidEmail(jobDoc.hrEmail) ? jobDoc.hrEmail : allDetectedEmails[0] || '';
    jobDoc.isPortalOnly = portalInfo.isPortalOnly && allDetectedEmails.length === 0;
    jobDoc.portalUrls = portalInfo.portalUrls;
    jobDoc.analyzedByAI = false;
  }

  jobDoc.rawCombinedText = combinedRaw.slice(0, 30000);
  await jobDoc.save();

  return {
    job: jobDoc,
    detectedEmails: allDetectedEmails,
    aiStatus,
    aiWarning,
  };
}

/**
 * Step 7: Extract recruiter emails from uploaded screenshots using Gemini Vision + OCR fallback.
 */
export async function runRecruiterExtractionPipeline(imageFileMetaList = []) {
  const ocrTexts = [];
  for (const img of imageFileMetaList) {
    const ocr = await extractTextWithOCR(img.filePath);
    if (ocr.text) ocrTexts.push(ocr.text);
  }
  const combinedOcr = ocrTexts.join('\n\n');
  const ocrEmails = extractEmailsFromText(combinedOcr);
  const ocrPortal = detectApplicationPortal(combinedOcr);

  if (!isGeminiConfigured()) {
    return {
      recruiterName: '',
      companyName: '',
      designation: '',
      detectedEmails: ocrEmails.map((email) => ({
        email,
        name: '',
        designation: '',
        confidence: 'medium',
      })),
      isUnclear: ocrEmails.length === 0 && !ocrPortal.isPortalOnly,
      clarificationMessage:
        ocrEmails.length === 0
          ? 'GEMINI_API_KEY is not configured and OCR could not clearly detect an email address. Please enter the recruiter email manually or configure Gemini Vision.'
          : 'Extracted via local OCR fallback. Please verify before sending.',
      isPortalOnly: ocrPortal.isPortalOnly,
      portalUrls: ocrPortal.portalUrls,
      extractionMethod: 'ocr',
      aiStatus: 'not_configured',
    };
  }

  try {
    const visionResult = await extractRecruiterFromImagesWithGemini({
      imageFiles: imageFileMetaList,
      ocrText: combinedOcr,
    });

    const seen = new Set();
    const mergedEmails = [];
    for (const entry of visionResult.detectedEmails || []) {
      const clean = String(entry.email || '').trim().toLowerCase();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      mergedEmails.push({
        email: clean,
        name: entry.name || '',
        designation: entry.designation || '',
        confidence: entry.confidence || 'medium',
      });
    }
    for (const email of ocrEmails) {
      if (!seen.has(email)) {
        seen.add(email);
        mergedEmails.push({ email, name: '', designation: '', confidence: 'low' });
      }
    }

    return {
      recruiterName: visionResult.recruiterName || mergedEmails[0]?.name || '',
      companyName: visionResult.companyName || '',
      designation: visionResult.designation || mergedEmails[0]?.designation || '',
      detectedEmails: mergedEmails,
      isUnclear: Boolean(visionResult.isUnclear || (mergedEmails.length === 0 && !visionResult.isPortalOnly)),
      clarificationMessage:
        visionResult.clarificationMessage ||
        (mergedEmails.length === 0 && !visionResult.isPortalOnly
          ? 'No email address could be read clearly from the screenshot. Please enter it manually.'
          : ''),
      isPortalOnly: Boolean(visionResult.isPortalOnly || ocrPortal.isPortalOnly),
      portalUrls: dedupeStrings([...(visionResult.portalUrls || []), ...ocrPortal.portalUrls]),
      extractionMethod: 'gemini-vision',
      aiStatus: 'completed',
    };
  } catch (err) {
    return {
      recruiterName: '',
      companyName: '',
      designation: '',
      detectedEmails: ocrEmails.map((email) => ({
        email,
        name: '',
        designation: '',
        confidence: 'medium',
      })),
      isUnclear: ocrEmails.length === 0,
      clarificationMessage: `Gemini Vision encountered an issue (${err?.message || 'unknown error'}). Fell back to local OCR — please verify carefully.`,
      isPortalOnly: ocrPortal.isPortalOnly,
      portalUrls: ocrPortal.portalUrls,
      extractionMethod: 'ocr',
      aiStatus: 'fallback',
    };
  }
}

export async function runResumeParsingPipeline(resumeDoc) {
  if (!resumeDoc.extractedText && resumeDoc.fileData && resumeDoc.fileData.length > 0) {
    const parsed = await extractTextFromBuffer(
      resumeDoc.fileData,
      resumeDoc.originalFilename,
      resumeDoc.mimeType
    );
    resumeDoc.extractedText = parsed.text;
  }

  // Always extract email fallback cleanly even if AI is not configured
  const fallbackEmails = extractEmailsFromText(resumeDoc.extractedText);
  if (!isGeminiConfigured()) {
    resumeDoc.extractedProfile = {
      ...resumeDoc.extractedProfile,
      email: resumeDoc.extractedProfile?.email || fallbackEmails[0] || '',
    };
    resumeDoc.isParsedByAI = false;
    await resumeDoc.save();
    return {
      resume: resumeDoc,
      aiStatus: 'not_configured',
      aiWarning:
        'GEMINI_API_KEY is not configured. Resume text was extracted locally; add GEMINI_API_KEY for full structured resume parsing.',
    };
  }

  const parsedProfile = await parseResumeWithGemini(resumeDoc.extractedText);
  resumeDoc.extractedProfile = {
    ...parsedProfile,
    email: parsedProfile.email || fallbackEmails[0] || '',
  };
  resumeDoc.isParsedByAI = true;
  await resumeDoc.save();

  return { resume: resumeDoc, aiStatus: 'completed', aiWarning: null };
}

export async function runMatchingPipeline({ job, resume }) {
  // Always ensure we invoke real Gemini matching (throws 503 GEMINI_NOT_CONFIGURED if missing)
  return matchJobAndResumeWithGemini({
    job,
    resumeProfile: resume.extractedProfile,
    resumeText: resume.extractedText,
  });
}

export async function runEmailGenerationPipeline(params) {
  return generateEmailWithGemini(params);
}

export function getOriginalFilePath(storageReference) {
  return path.resolve(resolveSafeStoragePath(storageReference, env.uploadDir));
}
