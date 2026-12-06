
import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://minutes-production.up.railway.app';
const TRANSCRIPTION_API_URL = `${API_BASE_URL}/api/ai/transcriptions`;

// Configure axios to include credentials and headers globally
axios.interceptors.request.use((config) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.withCredentials = true;
  return config;
}, (error) => {
  return Promise.reject(error);
});

export const processAudio = async (file) => {
  if (!file) {
    throw new Error('No audio file provided');
  }

  // Updated to 25MB Limit
  const MAX_SIZE = 25 * 1024 * 1024;
  if (file.size > MAX_SIZE) {
    throw new Error('El archivo no debe exceder 25MB.');
  }

  const formData = new FormData();
  formData.append('file', file);
  // Optional: prompt to guide style or vocabulary
  // formData.append('prompt', 'Transcribe la siguiente reunión de negocios en español.');

  try {
    const response = await axios.post(TRANSCRIPTION_API_URL, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });

    if (response.data && response.data.text) {
      return response.data.text;
    } else {
      throw new Error('La respuesta de la API no contiene texto.');
    }
  } catch (error) {
    console.error('Transcription error:', error.response?.data || error);
    if (error.response) {
      throw new Error(`Error de transcripción (${error.response.status}): ${error.response.data?.message || error.message}`);
    }
    throw new Error(`Error de conexión: ${error.message}`);
  }
};
