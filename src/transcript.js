// The chronological source/translation pairs are kept in RAM until the user
// explicitly opts in to exporting them. No drafts, audio or diagnostics.
export function makeTranscript(turns, unavailable) {
 if (!turns.length) return null;
 const pad = (n, width = 2) => String(n).padStart(width, '0');
 const d = new Date(turns.at(-1).timestamp);
 const name = [pad(d.getFullYear(),4),pad(d.getMonth()+1),pad(d.getDate())].join('-')+'_'+
  [pad(d.getHours()),pad(d.getMinutes()),pad(d.getSeconds()),pad(d.getMilliseconds(),3)].join('-')+'.txt';
 const text = turns.map(turn => [
  turn.text,
  turn.translationError || turn.translation == null ? unavailable : turn.translation,
  '-----'
 ].join('\n')).join('\n')+'\n';
 return {name,text};
}

// Await durable native writes before clearing. Rejection propagates to caller
// and leaves all conversation state intact.
export async function exportBeforeClear(turns, unavailable, write, clear) {
 const file = makeTranscript(turns, unavailable);
 const result = file ? await write(file) : null;
 clear();
 return result;
}
