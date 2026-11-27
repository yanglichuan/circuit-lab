export const QUESTIONS = Object.freeze([
  {
    question: '闭合开关后灯泡发光，这时电路处于什么状态？',
    options: ['通路', '断路', '短路'],
    answer: 0,
    explanation: '处处连通、有电流通过用电器的电路叫通路。',
  },
  {
    question: '开关断开时，电路中有电流吗？',
    options: ['有，只是很小', '没有', '灯泡里还存着电'],
    answer: 1,
    explanation: '断路（开路）时电路在某处断开，电荷无法形成持续的定向移动，所以没有电流。',
  },
  {
    question: '用一根导线直接把灯泡两端连起来，会发生什么？',
    options: ['灯泡更亮', '灯泡熄灭，电流很大，可能烧坏电源', '没有任何变化'],
    answer: 1,
    explanation: '电流几乎全部从电阻极小的导线流过（短路），电流非常大，会损坏电源，甚至引发火灾！',
  },
  {
    question: '灯丝烧断后，电路变成了什么状态？',
    options: ['通路', '断路', '短路'],
    answer: 1,
    explanation: '灯丝断开相当于电路在灯泡处断开，所以是断路。',
  },
  {
    question: '在金属导线中，实际发生定向移动的是？',
    options: ['正电荷', '自由电子', '原子核'],
    answer: 1,
    explanation: '金属中是自由电子在移动，方向与规定的电流方向相反（从负极流向正极）。',
  },
]);

function createOptionButton(text, onSelect) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quiz-option';
  button.textContent = text;
  button.addEventListener('click', onSelect);
  return button;
}

/**
 * 渲染随堂测验。每题只能作答一次，答对全部触发 onAllCorrect。
 */
export function renderQuiz(container, { onAnswer, onAllCorrect }) {
  const results = new Array(QUESTIONS.length).fill(null);
  const score = document.createElement('div');
  score.className = 'quiz-score';
  const updateScore = () => {
    const correct = results.filter(Boolean).length;
    const answered = results.filter((r) => r !== null).length;
    score.textContent = `已答 ${answered} / ${QUESTIONS.length} · 答对 ${correct} 题`;
    if (correct === QUESTIONS.length) onAllCorrect();
  };
  const cards = QUESTIONS.map((item, index) => createQuestionCard(item, index, (isCorrect) => {
    results[index] = isCorrect;
    onAnswer(isCorrect);
    updateScore();
  }));
  container.replaceChildren(score, ...cards);
  updateScore();
}

function createQuestionCard(item, index, onResult) {
  const card = document.createElement('div');
  card.className = 'quiz-card';
  const title = document.createElement('div');
  title.className = 'quiz-question';
  title.textContent = `${index + 1}. ${item.question}`;
  const options = document.createElement('div');
  options.className = 'quiz-options';
  const feedback = document.createElement('div');
  feedback.className = 'quiz-feedback';
  const buttons = item.options.map((text, optionIndex) => createOptionButton(text, () => {
    const isCorrect = optionIndex === item.answer;
    buttons.forEach((button, i) => {
      button.disabled = true;
      button.classList.toggle('is-correct', i === item.answer);
      button.classList.toggle('is-wrong', i === optionIndex && !isCorrect);
    });
    feedback.textContent = `${isCorrect ? '✅ 答对了！' : '❌ 再想想～'} ${item.explanation}`;
    feedback.dataset.correct = String(isCorrect);
    onResult(isCorrect);
  }));
  options.append(...buttons);
  card.append(title, options, feedback);
  return card;
}
