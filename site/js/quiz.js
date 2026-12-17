// The quiz file: its format check, and the sample shown until the host loads one.

export const SAMPLE = {
  title: 'Sample quiz',
  categories: [
    {
      title: 'Born online',
      clues: [
        {
          clue: "This search engine's name is a play on a word for 1 followed by 100 zeros",
          response: 'What is Google?',
        },
        { clue: 'Tim Berners-Lee proposed it while working at CERN in 1989', response: 'What is the World Wide Web?' },
        { clue: 'When it launched in 1995, Amazon sold only these', response: 'What are books?' },
        {
          clue: 'The first message sent over ARPANET in 1969 was meant to be LOGIN, but the system crashed after these two letters',
          response: 'What is LO?',
        },
        {
          clue: 'In 1971 Ray Tomlinson picked this symbol to separate the user from the host in network email',
          response: 'What is the @ sign?',
        },
      ],
    },
    {
      title: 'Dev life',
      clues: [
        { clue: 'The HTTP status code that means Not Found', response: 'What is 404?' },
        { clue: 'Linus Torvalds wrote this version control system in 2005', response: 'What is Git?' },
        { clue: 'The S3 in Amazon S3 is short for this', response: 'What is Simple Storage Service?' },
        {
          clue: "In 1947, Grace Hopper's team taped one of these into their logbook as the first actual bug",
          response: 'What is a moth?',
        },
        {
          clue: 'In what year did the first version of JavaScript ship? Closest guess scores.',
          response: 'What is 1995?',
          number: true,
        },
      ],
    },
  ],
  final: {
    category: 'Firsts',
    clue: 'The first website, info.cern.ch, went live in this year',
    response: 'What is 1991?',
  },
  tiebreakers: [{ clue: 'In what year was the first iPhone released?', response: '2007' }],
};

// Optional extras: "final" {category, clue, response} and "tiebreakers" [{clue, response}] (or one "tiebreaker")
const strs = (o, ...ks) => !!o && ks.every((k) => typeof o[k] === 'string');

export const tbList = (q) => (Array.isArray(q.tiebreakers) ? q.tiebreakers : q.tiebreaker ? [q.tiebreaker] : []);

// 1 to 6 categories, each with exactly 5 clues that have "clue" and "response" strings
export const validQuiz = (q) =>
  q &&
  (q.final == null || strs(q.final, 'category', 'clue', 'response')) &&
  tbList(q).every((t) => strs(t, 'clue', 'response')) &&
  Array.isArray(q.categories) &&
  q.categories.length >= 1 &&
  q.categories.length <= 6 &&
  q.categories.every(
    (c) =>
      c &&
      typeof c.title === 'string' &&
      Array.isArray(c.clues) &&
      c.clues.length === 5 &&
      c.clues.every((x) => x && typeof x.clue === 'string' && typeof x.response === 'string'),
  );
