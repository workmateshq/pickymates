// Dilemmas for Pickymates' "Split the room" mode: each player gets one a round and fills in the blank, trying to
// make the deal so finely balanced that the room splits right down the middle. "ideas" fill the blank for anyone
// who's stuck (and for anyone who runs out of time). Workplace-safe, a little cheeky.
// Runs in the browser (window.PickymatesDilemmas) and in Node for tests (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PickymatesDilemmas = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const DEAL = 'Would you take the deal?';
  const TEMPLATES = [
    { text: 'You can retire tomorrow on full pay, but ___.', ask: DEAL, ideas: ['you have to move back in with your parents', 'you can never leave your home town again', 'you have to reply to every work email forever'] },
    { text: 'You get a free holiday every year for life, but ___.', ask: DEAL, ideas: ['your boss comes with you', 'you never get to choose where', 'it is always in the same caravan park'] },
    { text: 'You can eat anything you like and never gain weight, but ___.', ask: DEAL, ideas: ['everything tastes faintly of fish', 'you have to eat it standing up', 'you can only eat with a teaspoon'] },
    { text: 'You never have to go to another meeting, but ___.', ask: DEAL, ideas: ['you have to sing every update to the team', 'every decision gets made without you', 'you sit next to the printer forever'] },
    { text: 'You can speak every language fluently, but ___.', ask: DEAL, ideas: ['only in a whisper', 'you forget how to read', 'you can never stop translating out loud'] },
    { text: 'You will be famous for the rest of your life, but ___.', ask: DEAL, ideas: ['for something deeply embarrassing', 'nobody remembers your name', 'only in Belgium'] },
    { text: 'You get a four-day work week forever, but ___.', ask: DEAL, ideas: ['you start at 5am', 'the fifth day is spent at your in-laws', 'every lunch break is ten minutes'] },
    { text: 'You can teleport anywhere in the world, but ___.', ask: DEAL, ideas: ['you always arrive with no shoes on', 'it takes exactly as long as driving', 'you scream the whole way'] },
    { text: 'You always get a car park right outside, but ___.', ask: DEAL, ideas: ['your car plays the national anthem when you park', 'you have to reverse into every spot', 'everyone claps when you arrive'] },
    { text: 'Your phone battery never runs out, but ___.', ask: DEAL, ideas: ['your mum can read all your messages', 'the screen is stuck at full brightness', 'it rings at full volume once an hour'] },
    { text: 'You can read anyone\'s mind, but ___.', ask: DEAL, ideas: ['they can read yours too', 'only when they are thinking about lunch', 'you can never turn it off'] },
    { text: 'You get $10 million tomorrow, but ___.', ask: DEAL, ideas: ['you can never tell anyone where it came from', 'you have to spend it all within a year', 'it is all in coins'] },
    { text: 'You will never be sick again, but ___.', ask: DEAL, ideas: ['you sneeze every time someone says your name', 'you can never take a sick day', 'you always have mild hiccups'] },
    { text: 'You can have your dream job, but ___.', ask: DEAL, ideas: ['it pays minimum wage', 'your ex is your manager', 'the commute is three hours each way'] },
    { text: 'You get a lifetime supply of your favourite food, but ___.', ask: DEAL, ideas: ['it is the only thing you can ever eat', 'it is delivered at 3am', 'it always arrives slightly cold'] },
    { text: 'You can live to 150 in perfect health, but ___.', ask: DEAL, ideas: ['you have to work until you are 140', 'everyone you know only lives to 80', 'you age backwards in your last 50 years'] },
    { text: 'Every traffic light turns green for you, but ___.', ask: DEAL, ideas: ['every other light in town turns red', 'your car horn only plays one song', 'you can only drive at 40'] },
    { text: 'Your boss doubles your salary, but ___.', ask: DEAL, ideas: ['you have to call them "Your Majesty"', 'your desk moves into their office', 'every email you send is CCed to them'] },
    { text: 'You will win every argument you ever have, but ___.', ask: DEAL, ideas: ['you always lose your keys', 'nobody will ever argue with you again', 'you have to rap your argument'] },
    { text: 'You can stop time whenever you like, but ___.', ask: DEAL, ideas: ['you age twice as fast while it is stopped', 'it only works on Mondays', 'you have to say "freeze" very loudly'] },
    { text: 'You can work from anywhere in the world, but ___.', ask: DEAL, ideas: ['your camera has to be on all day', 'you have to keep head office hours', 'your wifi is always just slightly too slow'] },
    { text: 'You can become invisible whenever you want, but ___.', ask: DEAL, ideas: ['your clothes stay visible', 'you can only do it while holding your breath', 'you hum loudly the whole time'] },
    { text: 'You never have to do housework again, but ___.', ask: DEAL, ideas: ['a stranger lives in your spare room', 'your house is always slightly sticky', 'you have to do everyone else\'s'] },
    { text: 'You get to meet your hero, but ___.', ask: DEAL, ideas: ['they are rude to you', 'you can only talk about the weather', 'your mum comes with you'] },
    { text: 'You can redo any one day of your life, but ___.', ask: DEAL, ideas: ['you lose a random day from next year', 'you have to wear the same outfit', 'you can\'t remember what went wrong'] },
    { text: 'You will always know the perfect thing to say, but ___.', ask: DEAL, ideas: ['you have to say it in a pirate voice', 'only ten seconds too late', 'you can never use the letter E'] },
    { text: 'You can skip every queue for the rest of your life, but ___.', ask: DEAL, ideas: ['everyone in the queue boos you', 'you have to wear a sash that says "VIP"', 'you can never use a lift again'] },
    { text: 'You can fly, but ___.', ask: DEAL, ideas: ['only as fast as you can walk', 'only a metre off the ground', 'you have to flap your arms the whole time'] },
    { text: 'You get a personal chef for life, but ___.', ask: DEAL, ideas: ['they only cook soup', 'they live in your house', 'they critique everything you eat out'] },
    { text: 'You will never feel tired again, but ___.', ask: DEAL, ideas: ['you can never sleep again', 'you always feel a bit cold', 'you yawn every time someone talks to you'] },
    { text: 'You can have any house you want, but ___.', ask: DEAL, ideas: ['it is next door to your boss', 'it has no internet', 'your parents get the spare room'] },
    { text: 'You can be the best in the world at one skill, but ___.', ask: DEAL, ideas: ['it is juggling', 'you can never earn money from it', 'you are terrible at everything else'] },
    { text: 'You never have to pay for anything ever again, but ___.', ask: DEAL, ideas: ['every purchase is announced over a loudspeaker', 'you can only shop at petrol stations', 'you can never own a car'] },
    { text: 'Would you take a free trip around the world if ___?', ideas: ['you had to go with your manager', 'you could only travel by bus', 'it had to start tomorrow'] },
    { text: 'Would you eat a cricket for $1,000 if ___?', ideas: ['your whole team had to watch', 'it was still wriggling', 'you had to chew it for a full minute'] },
    { text: 'Would you swap lives with your boss for a week if ___?', ideas: ['they got your life too', 'you had to do all their meetings', 'you could not tell anyone'] },
    { text: 'Would you go to space if ___?', ideas: ['there was a 1 in 100 chance of not coming back', 'you had to share a room for six months', 'you could never eat fresh food again'] },
    { text: 'Would you move to a tropical island if ___?', ideas: ['there was no internet', 'you had to take your whole team', 'it rained every afternoon'] },
    { text: 'Would you give up your phone for a year for $50,000 if ___?', ideas: ['you had to use a fax machine instead', 'everyone else kept theirs', 'you could still use a landline'] },
    { text: 'Would you live in a real castle if ___?', ideas: ['it was haunted', 'tourists could walk through every day', 'it had no heating'] },
    { text: 'Would you go on a reality TV show if ___?', ideas: ['your family could watch every episode', 'you were guaranteed to win', 'you had to cry on camera once a week'] },
    { text: 'Would you shave your head for charity if ___?', ideas: ['it was live on the company stream', 'your boss did it too', 'you had to keep it shaved for a year'] },
  ];

  // Fisher-Yates shuffle of 0..n-1 with an injectable random source (tests use a seeded one).
  function shuffledIndexes(n, random = Math.random) {
    const out = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // The finished dilemma: the template with the answer in the blank.
  const fill = (template, answer) => template.text.replace('___', answer);

  return { TEMPLATES, shuffledIndexes, fill };
});
