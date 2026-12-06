export const axes = {
  palette: { name: '색감', values: ['무채색·중성색 중심', '유채색 중심'] },
  fit: {
    name: '실루엣',
    values: ['유연하고 여유로운 핏', '각이 잡힌 정돈된 핏'],
  },
  detail: { name: '디테일', values: ['간결한 디테일', '장식적인 디테일'] },
  texture: { name: '질감', values: ['부드러운 표면', '탄탄하고 매끈한 표면'] },
};
export const unknown = '판단 보류';

export function patterns(rows) {
  return Object.entries(axes)
    .flatMap(([axis, { values }]) =>
      values.map((value) => ({
        axis,
        value,
        ids: rows.filter((row) => row[axis] === value).map((row) => row.id),
      })),
    )
    .filter((item) => item.ids.length)
    .sort((a, b) => b.ids.length - a.ids.length);
}

// Prefer uncertain axes and pairs with matching observations on other axes.
export function nextQuestion(rows, answers) {
  if (answers.length >= 3) return null;
  const usedPairs = new Set(answers.map((a) => a.pair.join('-')));
  const usedAxes = new Set(answers.map((a) => a.axis));
  const options = [];
  for (let i = 0; i < rows.length; i++) {
    for (const other of rows.slice(i + 1)) {
      const one = rows[i];
      const pair = [one.id, other.id];
      if (usedPairs.has(pair.join('-'))) continue;
      for (const axis of Object.keys(axes)) {
        if (
          usedAxes.has(axis) ||
          one[axis] === unknown ||
          other[axis] === unknown ||
          one[axis] === other[axis]
        )
          continue;
        const context = Object.keys(axes).filter((key) => key !== axis);
        const matches = context.filter(
          (key) => one[key] !== unknown && one[key] === other[key],
        ).length;
        const counts = axes[axis].values.map(
          (value) => rows.filter((row) => row[axis] === value).length,
        );
        const balance = Math.min(...counts) / Math.max(...counts);
        options.push({ pair, axis, score: matches * 2 + balance });
      }
    }
  }
  options.sort((a, b) => b.score - a.score);
  if (options.length) return options[0];
  if (!answers.length && rows.length >= 2)
    return { pair: [rows[0].id, rows[1].id], axis: null };
  return null;
}

export function profile(rows, answers) {
  const signals = patterns(rows);
  const checks = answers.map((answer) => {
    const chosen = rows.find((row) => row.id === answer.choice);
    return {
      ...answer,
      note: chosen?.note,
      value: chosen && answer.axis ? chosen[answer.axis] : null,
    };
  });
  const addressed = new Set(checks.map((check) => check.axis));
  const remaining = signals.filter((signal) => !addressed.has(signal.axis));
  const primary = checks
    .filter((check) => check.value)
    .map((check) => check.value);
  const picked = [
    ...new Set(
      checks.filter((check) => check.choice).map((check) => check.choice),
    ),
  ];
  const lead =
    primary.join(' · ') ||
    (picked.length
      ? `사진 ${picked.join(', ')}의 분위기`
      : remaining[0]?.value || '추가 단서가 필요한 스타일');
  return { lead, checks, remaining };
}
