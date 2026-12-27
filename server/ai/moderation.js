import { callLLM } from './llmClient.js';

// Leetspeak & obfuscation normalizer so simple evasions like "f*ck" or "id10t" are caught
function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!|]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[5$]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

const ABUSIVE_PATTERNS = [
  /\b(fuck|fucking|fucked|fucker|motherfucker|mf)\b/,
  /\b(shit|bullshit|shitty|asshole|bitch|bastard|dickhead|prick|cunt|whore|slut)\b/,
  /\b(idiot|moron|stupid\s+idiot|loser\s+die|retard|retarded|scumbag|trash\s+human)\b/,
  /\b(kill\s+yourself|kys|go\s+die|i\s+will\s+kill|die\s+in\s+a\s+fire|hope\s+you\s+die|murder\s+you)\b/,
  /\b(nigger|faggot|chink|spic|paki|kike)\b/,
  /\b(madarchod|behenchod|bhenchod|chutiya|bhosdike|harami|randi|gandu|kamina|mc|bc)\b/,
  /\b(scam\s+link|free\s+crypto|double\s+your\s+money|fix\s+match\s+dm)\b/,
];

// Also check raw stripped version for obfuscations like f*ck, sh*t, b*tch, a$$hole
const RAW_OBFUSCATED_PATTERNS = [
  /f[\s*._-]*u?[\s*._-]*c[\s*._-]*k/i,
  /b[\s*._-]*i[\s*._-]*t[\s*._-]*c[\s*._-]*h/i,
  /s[\s*._-]*h[\s*._-]*i[\s*._-]*t/i,
  /a[\s*._-]*s[\s*._-]*s[\s*._-]*h[\s*._-]*o[\s*._-]*l[\s*._-]*e/i,
  /c[\s*._-]*u[\s*._-]*n[\s*._-]*t/i,
  /n[\s*._-]*i[\s*._-]*g[\s*._-]*g/i,
  /c[\s*._-]*h[\s*._-]*u[\s*._-]*t[\s*._-]*i[\s*._-]*y[\s*._-]*a/i,
];

export function localModerate(text) {
  const raw = String(text || '');
  const norm = normalizeText(raw);

  for (const pat of ABUSIVE_PATTERNS) {
    if (pat.test(norm)) {
      return { allowed: false, reason: 'Message contains abusive or hateful language.', engine: 'local-guard' };
    }
  }
  for (const pat of RAW_OBFUSCATED_PATTERNS) {
    if (pat.test(raw)) {
      return { allowed: false, reason: 'Message contains abusive or obfuscated profanity.', engine: 'local-guard' };
    }
  }
  if (/https?:\/\/\S+/.test(raw) && /(bet|casino|crypto|telegram|whatsapp)/i.test(raw)) {
    return { allowed: false, reason: 'Promotional spam or betting links are not allowed.', engine: 'local-guard' };
  }
  return { allowed: true, engine: 'local-guard' };
}

/**
 * Multi-layer AI chat moderation.
 * Layer 1: instant local abuse/slur/threat/spam guardrail (always active).
 * Layer 2: optional LLM moderation when an API key is configured.
 * Either layer flagging abuse rejects the message (HTTP 422 in route).
 */
export async function moderateMessage(config, text) {
  const local = localModerate(text);
  if (!local.allowed) return local;

  const llmRes = await callLLM({
    config,
    maxTokens: 40,
    temperature: 0,
    systemPrompt: [
      'You are a strict live sports chat moderator.',
      'Classify whether the user message contains hate speech, slurs, harassment, threats, explicit profanity, personal attacks, or spam.',
      'Friendly cricket banter like "what a six", "bowler got smashed", "worst shot ever", "chase is on" is ALLOWED.',
      'Respond with ONLY JSON: {"allowed":true} or {"allowed":false,"reason":"short reason"}',
    ].join(' '),
    userPrompt: `Message: ${JSON.stringify(text)}`,
  });

  if (llmRes?.text) {
    try {
      const jsonMatch = llmRes.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (parsed.allowed === false) {
          return {
            allowed: false,
            reason: parsed.reason || 'Message flagged by AI moderation.',
            engine: llmRes.engine,
          };
        }
      }
    } catch {
      // Ignore malformed LLM moderation response and keep local decision
    }
  }

  return { allowed: true, engine: llmRes?.engine || 'local-guard' };
}
