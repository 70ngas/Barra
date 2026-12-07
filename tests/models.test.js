import test from 'node:test';
import assert from 'node:assert/strict';
import { isVoiceModel, voiceModelsOnly, chatModelsOnly } from '../src/utils/models.js';

test('isVoiceModel reconoce modelos de voz por el nombre', () => {
  assert.equal(isVoiceModel('whisper-large-v3-turbo'), true);
  assert.equal(isVoiceModel('openai/whisper-large-v3'), true);
  assert.equal(isVoiceModel('nvidia/parakeet-tdt-0.6b-v2'), true);
  assert.equal(isVoiceModel('gpt-4o-transcribe'), true);
  assert.equal(isVoiceModel('tts-1'), true);
  assert.equal(isVoiceModel('moonshotai/kimi-k3.1-pro'), false);
  assert.equal(isVoiceModel('nvidia/nemotron-3.5-lightning-30b-a3b'), false);
  assert.equal(isVoiceModel(''), false);
});

test('voiceModelsOnly filtra la lista y tolera datos corruptos', () => {
  assert.deepEqual(
    voiceModelsOnly(['whisper-1', 'kimi-k3.1-pro', 'gpt-4o-mini-transcribe', 'glm-5.3-flash']),
    ['whisper-1', 'gpt-4o-mini-transcribe']
  );
  assert.deepEqual(voiceModelsOnly(null), []);
  assert.deepEqual(voiceModelsOnly('whisper-1'), []);
});

test('chatModelsOnly excluye modelos de voz y tolera datos corruptos', () => {
  assert.deepEqual(
    chatModelsOnly(['whisper-1', 'kimi-k3.1-pro', 'gpt-4o-mini-transcribe', 'glm-5.3-flash']),
    ['kimi-k3.1-pro', 'glm-5.3-flash']
  );
  assert.deepEqual(chatModelsOnly(null), []);
  assert.deepEqual(chatModelsOnly('kimi-k3.1-pro'), []);
});
