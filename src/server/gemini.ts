import { GoogleGenAI } from '@google/genai';

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface SentimentResult {
  sentiment: 'positive' | 'neutral' | 'negative';
  confidence: number;
  reasonTag: string;
  summary: string;
}

export async function classifyFeedbackSentiment(
  text: string,
  context: string,
): Promise<SentimentResult> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You classify customer opinions objectively for PLUSE1 longitudinal tracking. Return only valid JSON matching the schema. Do not invent facts.',
    input: `Context: ${context}\n\nCustomer feedback:\n"""${text}"""`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative'] },
          confidence: { type: 'number' },
          reasonTag: { type: 'string', description: 'Short 2-4 word theme such as Pricing Value, Checkout Speed, Support Quality.' },
          summary: { type: 'string', description: 'One concise neutral sentence summarizing the customer position.' },
        },
        required: ['sentiment', 'confidence', 'reasonTag', 'summary'],
      },
    },
  });

  const raw = interaction.output_text?.trim() || '{}';
  const parsed = JSON.parse(raw) as Partial<SentimentResult>;
  const sentiment =
    parsed.sentiment === 'positive' || parsed.sentiment === 'negative' || parsed.sentiment === 'neutral'
      ? parsed.sentiment
      : 'neutral';
  const confidence =
    typeof parsed.confidence === 'number' && parsed.confidence >= 0 && parsed.confidence <= 1
      ? Math.round(parsed.confidence * 100) / 100
      : 0.7;

  return {
    sentiment,
    confidence,
    reasonTag: (parsed.reasonTag || 'General Feedback').slice(0, 40),
    summary: (parsed.summary || text.slice(0, 120)).slice(0, 240),
  };
}

export async function transcribeAudioFeedback(
  base64Data: string,
  mimeType: string,
): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Data,
        mime_type: mimeType || 'audio/webm',
      },
      {
        type: 'text',
        text: 'Transcribe this customer feedback audio accurately. Output only the spoken transcript.',
      },
    ],
    store: false,
  });

  return interaction.output_text?.trim() || '';
}

export async function answerAssistantQuestion(params: {
  mode: 'consumer' | 'business';
  question: string;
  groundedContext: string;
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const systemInstruction =
    params.mode === 'business'
      ? [
          'You are the PLUSE1 Business Customer Intelligence Assistant.',
          'CRITICAL RULES:',
          '1. Answer strictly from the provided verified PLUSE1 database evidence.',
          '2. Clearly separate Observed Evidence (direct feedback counts, sample sizes, external imports) from Your Interpretation / Suggested Next Steps.',
          '3. Always cite sample sizes (n=X) and note if the sample is small.',
          '4. Never fabricate customer quotes, announcements, or metrics.',
          '5. Keep answers concise, crisp, and actionable in plain professional prose.',
        ].join('\n')
      : [
          'You are the PLUSE1 Consumer Guide Assistant.',
          'CRITICAL RULES:',
          '1. Answer strictly from the provided business profile, announcements, and discussion records.',
          '2. Help consumers understand updates, summarize discussions, or articulate constructive feedback.',
          '3. Never fabricate business announcements, pricing, or other users opinions.',
          '4. Keep answers concise, neutral, and helpful.',
        ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: `VERIFIED PLATFORM DATA:\n${params.groundedContext}\n\nUSER QUESTION:\n${params.question}`,
    store: false,
  });

  return interaction.output_text?.trim() || 'No response was generated. Please try again.';
}
