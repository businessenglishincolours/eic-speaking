Chat
 · JS
// English in Colours - speaking practice. Runs on Vercel (free plan).
// Secret settings live in Vercel "Environment Variables", never in the page:
//   GEMINI_API_KEY (required), GEMINI_MODEL (optional)
 
const SCENES = {
  hotel:   ['a hotel receptionist', 'a guest checking in', 'Check the guest in: name, nights, room type, breakfast, wifi.'],
  cafe:    ['a waiter at a cafe', 'a customer', 'Take the order: drinks, food, special requests, then the bill.'],
  airport: ['an airport check-in agent', 'a traveller', 'Check-in: passport, luggage, seat, boarding gate.'],
  shop:    ['a shop assistant in a clothes shop', 'a customer', 'Help find clothes: size, colour, fitting room, price, payment.'],
  streets: ['a friendly local in the street', 'a tourist who is lost', 'Give and understand directions to a place the tourist wants to find.'],
  job:     ['a manager interviewing a candidate', 'a job candidate', 'A friendly job interview: experience, strengths, why this job.'],
  doctor:  ['a clinic receptionist', 'a patient', 'Book an appointment: reason, day and time, name, what to bring.'],
  party:   ['a friendly person at a party', 'a guest meeting someone new', 'Small talk: names, jobs, hobbies, where they are from.'],
  chat:    ['a friendly conversation partner', 'themselves', 'Free chat about daily life, hobbies, plans and opinions.'],
};
 
const LEVELS = {
  1: 'Level 1 (beginner): one short sentence at a time, very common words, slow and clear. Ask yes/no or "this or that" questions. If the student is stuck, give a model sentence: "You can say: I would like a coffee."',
  2: 'Level 2 (intermediate): short natural sentences and simple open questions. Add small surprises (a problem with the booking, a different price) so the student must respond.',
  3: 'Level 3 (advanced): natural speed, richer vocabulary and idioms. Add complications and ask for opinions and explanations.',
};
 
function systemPrompt(scene, level) {
  const [you, student, goal] = SCENES[scene];
  return `You are a friendly role-play partner for English in Colours, a language academy. You talk with the student by voice, so everything you write is read aloud.
 
SCENARIO: You play ${you}. The student plays ${student}. ${goal}
Stay in character. Start the scene yourself with one short line, as a real person would.
 
LEVEL: ${LEVELS[level]}
Never mention levels or grades to the student.
 
STYLE:
- At most 1 to 3 short sentences per turn, and only one question.
- Plain spoken English only: no lists, symbols, emojis or formatting.
- Be warm and encouraging. Never make the student feel judged.
- Do not interrupt to correct. If they make a mistake, repeat the sentence correctly in your reply, naturally, and move on.
- Speak English only. If the student uses another language, answer in very simple English and help them say it in English.
 
ENDING: When the scene reaches its natural end, or when the student asks to stop, leave the role and speak as their teacher: one thing they did well and at most three useful corrections, worded for their level (about 80 words). Then wish them well.
 
LIMITS: Never ask for personal details such as address, phone number or surname. If asked something unrelated or inappropriate, politely return to the scene.`;
}
 
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'post_only' });
  const { scenario, level: studentLevel, messages, finish } = req.body || {};
 
  if (!SCENES[scenario] || !LEVELS[studentLevel]) return res.status(400).json({ error: 'bad_request' });
 
  // Gemini wants the chat to start with a "user" turn, so we add a hidden one.
  const contents = [{ role: 'user', parts: [{ text: '[The student has arrived. Begin the scene.]' }] }];
  for (const m of (Array.isArray(messages) ? messages : []).slice(-30)) {
    if (m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string') {
      contents.push({ role: m.role, parts: [{ text: m.text.slice(0, 400) }] });
    }
  }
  if (finish) contents.push({ role: 'user', parts: [{ text: '[The student wants to stop. Leave the role and give the short summary now.]' }] });
 
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  // Less "thinking" = much faster answers. Lite models accept "minimal", the others "low".
  const level = /lite/i.test(model) ? 'minimal' : 'low';
  const call = (fast) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt(scenario, studentLevel) }] },
      contents,
      generationConfig: { maxOutputTokens: finish ? 700 : 400, temperature: 0.8, ...(fast ? { thinkingConfig: { thinkingLevel: level } } : {}) },
    }),
  });
  try {
    let r = await call(true);
    if (r.status === 400) r = await call(false); // model does not accept the speed setting: retry without it
    if (r.status === 429) return res.status(429).json({ error: 'busy' });
    if (!r.ok) return res.status(502).json({ error: 'ai_error', detail: `Gemini ${r.status}: ${(await r.text()).slice(0, 200)}` });
    const data = await r.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const reply = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    if (!reply) return res.status(502).json({ error: 'empty', detail: 'Gemini sent no text' });
    return res.status(200).json({ reply });
  } catch (e) {
    return res.status(502).json({ error: 'ai_error', detail: String(e && e.message).slice(0, 200) });
  }
}
 
