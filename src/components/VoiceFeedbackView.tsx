import { useEffect, useRef, useState } from 'react';
import { Mic, RotateCcw, Square, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { BusinessItem } from '../types.ts';

interface VoiceFeedbackViewProps {
  isSignedIn: boolean;
  onRequireAuth: () => void;
  businesses: BusinessItem[];
}

export function VoiceFeedbackView({
  isSignedIn,
  onRequireAuth,
  businesses,
}: VoiceFeedbackViewProps) {
  const [businessId, setBusinessId] = useState<string>(
    businesses[0] ? String(businesses[0].id) : '',
  );
  const [promptTopic, setPromptTopic] = useState('Sharing a quick voice opinion');
  const [isAnonymous, setIsAnonymous] = useState(false);

  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState('audio/webm');

  const [uploading, setUploading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [submittedAudioId, setSubmittedAudioId] = useState<number | null>(null);
  const [transcript, setTranscript] = useState('');
  const [sentimentInfo, setSentimentInfo] = useState<string>('');
  const [error, setError] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!businessId && businesses[0]) {
      setBusinessId(String(businesses[0].id));
    }
  }, [businesses, businessId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [previewUrl]);

  const startRecording = async () => {
    setError('');
    setSubmittedAudioId(null);
    setTranscript('');
    setSentimentInfo('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        'Browser audio recording is not supported here. You can still submit text feedback from Discover.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredType
        ? new MediaRecorder(stream, { mimeType: preferredType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      setMimeType(recorder.mimeType || preferredType || 'audio/webm');

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setAudioBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError('Microphone permission was denied or no microphone was detected.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const resetRecording = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAudioBlob(null);
    setPreviewUrl(null);
    setSeconds(0);
    setSubmittedAudioId(null);
    setTranscript('');
    setSentimentInfo('');
    setError('');
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });

  const handleSubmit = async () => {
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (!audioBlob || !businessId) return;
    setUploading(true);
    setError('');
    try {
      const base64 = await blobToBase64(audioBlob);
      const res = await apiRequest<{ audio: { id: number } }>('/api/voice', {
        method: 'POST',
        body: JSON.stringify({
          businessId: Number(businessId),
          mimeType,
          durationSeconds: Math.max(1, seconds),
          audioDataBase64: base64,
          questionOrStatement: promptTopic.trim() || 'Voice feedback submission',
          isAnonymous,
        }),
      });
      setSubmittedAudioId(res.audio.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload voice feedback.');
    } finally {
      setUploading(false);
    }
  };

  const handleTranscribe = async () => {
    if (!submittedAudioId) return;
    setTranscribing(true);
    setError('');
    try {
      const res = await apiRequest<{
        transcript: string;
        sentiment: { sentiment: string; reasonTag: string; confidence: number };
      }>(`/api/voice/${submittedAudioId}/transcribe`, { method: 'POST' });
      setTranscript(res.transcript);
      setSentimentInfo(
        `Classified as ${res.sentiment.sentiment} (${Math.round(res.sentiment.confidence * 100)}% confidence) · Theme: ${res.sentiment.reasonTag}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#101C2C]">
          Voice feedback
        </h1>
        <p className="mt-1 text-sm text-[#475569]">
          Record, preview, and submit spoken feedback directly in your browser. Transcription is
          optional and never blocks submission.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">Business</label>
            <select
              value={businessId}
              onChange={(e) => setBusinessId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#101C2C] mb-1">
              Topic or question
            </label>
            <input
              type="text"
              value={promptTopic}
              onChange={(e) => setPromptTopic(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#101C2C] focus:border-[#16A37A] focus:outline-none"
            />
          </div>
        </div>

        {/* Recorder surface */}
        <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-8 text-center">
          <div className="font-mono text-3xl font-semibold tabular-nums text-[#101C2C]">
            {mm}:{ss}
          </div>
          <p className="mt-1 text-xs text-[#475569]">
            {recording
              ? 'Recording in progress — speak clearly into your microphone'
              : audioBlob
                ? 'Recording ready to preview and submit'
                : 'Maximum 6 MB per clip'}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {!recording && !audioBlob && (
              <button
                onClick={startRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-[#16A37A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#118463] cursor-pointer"
              >
                <Mic className="h-4 w-4" />
                Start Recording
              </button>
            )}
            {recording && (
              <button
                onClick={stopRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-[#101C2C] px-6 py-3 text-sm font-semibold text-white hover:bg-[#1B2C42] cursor-pointer"
              >
                <Square className="h-4 w-4" />
                Stop Recording
              </button>
            )}
            {audioBlob && !recording && (
              <button
                onClick={resetRecording}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-[#101C2C] hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Re-record
              </button>
            )}
          </div>

          {previewUrl && (
            <div className="mt-6 flex justify-center">
              <audio controls src={previewUrl} className="w-full max-w-md" />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="accent-[#16A37A]"
            />
            Submit anonymously
          </label>

          <button
            onClick={handleSubmit}
            disabled={!audioBlob || uploading || submittedAudioId !== null}
            className="inline-flex items-center gap-2 rounded-lg bg-[#101C2C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            {uploading
              ? 'Uploading...'
              : submittedAudioId
                ? 'Voice feedback saved'
                : 'Submit Audio Feedback'}
          </button>
        </div>

        {submittedAudioId && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-3">
            <div className="text-sm font-medium text-emerald-900">
              Your voice opinion is saved to the timeline (Record #{submittedAudioId}).
            </div>
            {!transcript ? (
              <button
                onClick={handleTranscribe}
                disabled={transcribing}
                className="rounded-lg bg-[#101C2C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1B2C42] disabled:opacity-60 cursor-pointer"
              >
                {transcribing ? 'Transcribing audio...' : 'Transcribe & Classify Now'}
              </button>
            ) : (
              <div className="space-y-1">
                <div className="text-xs font-semibold text-emerald-900">Transcript</div>
                <p className="text-sm text-[#101C2C]">“{transcript}”</p>
                {sentimentInfo && <div className="text-xs text-[#475569]">{sentimentInfo}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
