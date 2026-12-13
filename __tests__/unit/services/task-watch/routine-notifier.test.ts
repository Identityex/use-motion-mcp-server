// Checks the request that wakes a Claude routine, and how failures surface.

import { describe, expect, it } from '@jest/globals';
import { fireRoutine, RoutineFireError } from '../../../../src/services/task-watch/routine-notifier';

const ROUTINE_ID = 'trig_01ABCDEFGHJKLMNOPQRSTUVW';
const TOKEN = 'sk-ant-oat01-test';

type Captured = { url: string; init: RequestInit };

const fakeFetch = (status: number, body: unknown, captured: Captured[]) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

describe('fireRoutine', () => {
  it('posts the text to the routine fire URL with its own token', async () => {
    const captured: Captured[] = [];
    const result = await fireRoutine(
      {
        routineId: ROUTINE_ID,
        token: TOKEN,
        fetchImpl: fakeFetch(200, { type: 'routine_fire', claude_code_session_id: 'session_1' }, captured),
      },
      'hello'
    );

    expect(result).toEqual({ sessionId: 'session_1' });
    expect(captured[0]!.url).toBe(`https://api.anthropic.com/v1/claude_code/routines/${ROUTINE_ID}/fire`);
    const headers = captured[0]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(JSON.parse(String(captured[0]!.init.body))).toEqual({ text: 'hello' });
  });

  it('throws with the status and error type when the routine refuses', async () => {
    const fetchImpl = fakeFetch(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }, []);
    const attempt = fireRoutine({ routineId: ROUTINE_ID, token: TOKEN, fetchImpl }, 'hello');
    await expect(attempt).rejects.toBeInstanceOf(RoutineFireError);
    await expect(fireRoutine({ routineId: ROUTINE_ID, token: TOKEN, fetchImpl }, 'hello')).rejects.toThrow(
      'HTTP 429, rate_limit_error'
    );
  });

  it('refuses an id that is not a routine id, before any request', async () => {
    const captured: Captured[] = [];
    await expect(
      fireRoutine({ routineId: '../../v1/messages', token: TOKEN, fetchImpl: fakeFetch(200, {}, captured) }, 'x')
    ).rejects.toThrow('trig_');
    expect(captured).toHaveLength(0);
  });
});
