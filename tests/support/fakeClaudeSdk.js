// Un SDK simulado: guarda lo que se le pide y entrega el mensaje final como lo haría `stream().finalMessage()`.
export const fakeSdk = (answers) => {
  const requests = [];
  class Client {
    constructor(options) { this.options = options; requests.options = options; }
    get messages() { return { stream: (body, options) => this.run('messages', body, options) }; }
    get beta() { return { messages: { stream: (body, options) => this.run('beta', body, options) } }; }
    get models() { return { retrieve: async (id) => ({ id }) }; }
    run(surface, body, options) {
      requests.push({ surface, body: structuredClone(body), options });
      const listeners = [];
      const answer = answers[Math.min(requests.length - 1, answers.length - 1)];
      return {
        on(event, listener) { if (event === 'text') listeners.push(listener); return this; },
        async finalMessage() {
          if (answer instanceof Error) throw answer;
          const message = typeof answer === 'function' ? await answer(body, options) : answer;
          for (const block of message.content) if (block.type === 'text') for (const listener of listeners) listener(block.text);
          return message;
        }
      };
    }
  }
  return { Client, requests };
};
export const message = (content, extra = {}) => ({ id: 'msg_1', model: 'claude-opus-5-5', stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content, ...extra });


// Para probar con el SDK real contra una red simulada: una respuesta por partes mínima.
export const sseBody = (text, model = 'claude-haiku-5-5') => [
  `event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_9', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 7, output_tokens: 1 } } })}\n\n`,
  'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
  `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })}\n\n`,
  'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null},"usage":{"output_tokens":3}}\n\n',
  'event: message_stop\ndata: {"type":"message_stop"}\n\n'].join('');
export const sseResponse = (text, model) => new Response(sseBody(text, model), { status: 200, headers: { 'content-type': 'text/event-stream' } });
