import { AI_MODELS } from '../config/aiConfig.js';
import { governedFetch as fetch } from '../services/aiEgress.js';
import { createClaudeClient } from '../services/claudeClient.js';
import { getAIInstance } from '../services/aiService.js';
import { getSpeechToText } from '../services/speechToText.js';
import { isDemoMode } from '../lib/demoMode.js';

const sendUpstreamError = (res, provider, response) => {
    const requestId = response.headers.get('x-request-id') || response.headers.get('fly-request-id');
    console.error(`[${provider} Proxy] Upstream request failed`, {
        status: response.status,
        requestId: requestId || undefined
    });
    const status = response.status === 429 ? 429 : 502;
    return res.status(status).json({
        error: 'UPSTREAM_SERVICE_ERROR',
        message: 'El proveedor externo no respondió correctamente'
    });
};

// Texto generado para las pantallas de Minutas (resumen general y análisis completo): la pantalla envía las
// instrucciones y el pedido, y recibe el texto por partes (`data: {"text": "…"}` y al final `data: [DONE]`).
export const aiCompletion = async (req, res) => {
    const controller = new AbortController();
    req.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
        const client = getAIInstance() || createClaudeClient({ models: AI_MODELS });
        const system = String(req.body?.system || '').slice(0, 20000);
        const prompt = String(req.body?.prompt || '');
        if (!prompt.trim()) return res.status(400).json({ error: 'PROMPT_REQUIRED', message: 'Falta el contenido a analizar.' });

        let started = false;
        const begin = () => {
            if (started) return;
            started = true;
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Connection', 'keep-alive');
        };
        await client.generate({
            model: AI_MODELS.chat,
            instructions: system || undefined,
            prompt,
            reasoningEffort: 'medium',
            signal: controller.signal,
            governanceContext: { useCase: 'chat' },
            onTextDelta: (text) => { begin(); res.write(`data: ${JSON.stringify({ text })}\n\n`); }
        });
        begin();
        res.write('data: [DONE]\n\n');
        res.end();
    } catch (error) {
        if (controller.signal.aborted) return res.end();
        console.error('[AI completion] Request failed:', { message: error.message, code: error.code, status: error.status, requestId: error.requestId });
        if (res.headersSent) return res.end();
        if (['AI_SCOPE_REQUIRED', 'AI_AUTHORIZATION_REQUIRED'].includes(error.code)) return res.status(403).json({ error: error.code, message: error.message });
        if (error.code === 'AI_NOT_CONFIGURED') return res.status(500).json({ error: 'AI_NOT_CONFIGURED', message: 'La IA no está configurada en este servidor.' });
        res.status(error.status === 429 ? 429 : error.code === 'AI_TIMEOUT' ? 504 : 502).json({ error: 'UPSTREAM_SERVICE_ERROR', message: 'El proveedor externo no respondió correctamente' });
    }
};

// Audio de una reunión subido desde Minutas, pasado a texto. El audio no se guarda.
export const aiTranscription = async (req, res) => {
    try {
        const file = req.file;
        if (!file?.buffer?.length) return res.status(400).json({ error: 'AUDIO_REQUIRED', message: 'Adjunta un archivo de audio.' });
        const text = await getSpeechToText().transcribe({ buffer: file.buffer, mime: file.mimetype || 'audio/mpeg', name: file.originalname || 'audio', useCase: 'minutes.transcription' });
        res.json({ text });
    } catch (error) {
        console.error('[AI transcription] Request failed:', { message: error.message, code: error.code, status: error.status });
        if (['AI_SCOPE_REQUIRED', 'AI_AUTHORIZATION_REQUIRED'].includes(error.code)) return res.status(403).json({ error: error.code, message: error.message });
        res.status(error.code === 'NO_SPEECH' ? 422 : error.status === 429 ? 429 : 502).json({ error: error.code || 'UPSTREAM_SERVICE_ERROR', message: error.code === 'NO_SPEECH' ? error.message : 'No se pudo transcribir el audio. Intenta nuevamente.' });
    }
};

export const firefliesProxy = async (req, res) => {
    try {
        // En la demo no hay cuenta de Fireflies: Minutas muestra las reuniones de muestra sin llamar afuera ni dar error.
        if (isDemoMode() && !process.env.FIREFLIES_API_KEY) return res.json({ data: { transcripts: [], user: null } });
        const apiKey = process.env.FIREFLIES_API_KEY;
        if (!apiKey) return res.status(500).json({ error: "Missing Fireflies API Key" });

        const response = await fetch('https://api.fireflies.ai/graphql', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
                'User-Agent': 'BrainStudioIntelligence/2.0'
            },
            body: JSON.stringify(req.body)
        });

        if (!response.ok) return sendUpstreamError(res, 'Fireflies', response);
        const data = await response.json();
        res.json(data);
    } catch (error) {
        console.error('[Fireflies Proxy] Connection failed:', error.message);
        if (['AI_SCOPE_REQUIRED', 'AI_AUTHORIZATION_REQUIRED'].includes(error.code)) return res.status(403).json({ error: error.code, message: error.message });
        res.status(504).json({ error: 'UPSTREAM_SERVICE_ERROR' });
    }
};
