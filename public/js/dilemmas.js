// Dilemmas for Pickymates' "Divide the room" mode: each player gets one a round and fills in the blank, trying to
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
    // ---------- Life's big hypotheticals ----------
    { text: 'You can know the exact date you\'ll die, but ___.', ask: DEAL, ideas: ['you can never tell anyone', 'it\'s sooner than you\'d hope', 'you can\'t change it no matter what'] },
    { text: 'You can relive your happiest day once a year, but ___.', ask: DEAL, ideas: ['you forget it the moment it ends', 'you lose a normal day for it', 'you can\'t change a single thing'] },
    { text: 'You can erase one memory forever, but ___.', ask: DEAL, ideas: ['you can\'t choose which one', 'everyone else still remembers it', 'you lose the lesson you learned from it'] },
    { text: 'You\'ll find true love tomorrow, but ___.', ask: DEAL, ideas: ['it only lasts ten years', 'they live on the other side of the world', 'your family will never approve'] },
    { text: 'You can see one minute into the future, but ___.', ask: DEAL, ideas: ['only when you sneeze', 'you can never change what you see', 'you see everyone else\'s too'] },
    { text: 'You\'ll never feel embarrassed again, but ___.', ask: DEAL, ideas: ['you\'ll never feel proud either', 'everyone remembers your worst moments', 'you lose your sense of shame entirely'] },
    { text: 'You can talk to your younger self for five minutes, but ___.', ask: DEAL, ideas: ['they won\'t believe a word', 'anything you change rewrites who you are now', 'they get to ask you one question you must answer honestly'] },
    { text: 'You get to know what everyone really thinks of you, but ___.', ask: DEAL, ideas: ['you can never unknow it', 'they find out what you think of them', 'it\'s only the people closest to you'] },
    { text: 'You\'ll be loved by everyone you meet, but ___.', ask: DEAL, ideas: ['no one will ever take you seriously', 'you\'ll never know who truly means it', 'you can\'t love anyone back'] },
    { text: 'You can undo your biggest regret, but ___.', ask: DEAL, ideas: ['you lose your best memory with it', 'you won\'t remember why you wanted to', 'a stranger gets the regret instead'] },
    { text: 'You\'ll always be right, but ___.', ask: DEAL, ideas: ['no one will ever believe you', 'you can\'t explain why', 'you\'ll never enjoy a surprise again'] },
    { text: 'You can live anywhere in the world for free, but ___.', ask: DEAL, ideas: ['you can never come home', 'you have to choose in the next ten seconds', 'you can never move again'] },
    { text: 'You\'ll be the smartest person alive, but ___.', ask: DEAL, ideas: ['you\'ll never be able to explain anything', 'everyone finds you exhausting', 'you lose your sense of humour'] },
    { text: 'You\'ll never lose anything again, but ___.', ask: DEAL, ideas: ['you can never throw anything away either', 'everything you own makes a faint humming noise', 'it only counts for things you don\'t care about'] },
    { text: 'You can hear any song by just thinking of it, but ___.', ask: DEAL, ideas: ['you can never get it out of your head', 'everyone near you hears it too', 'it\'s always slightly out of tune'] },
    { text: 'You get a second life to live after this one, but ___.', ask: DEAL, ideas: ['you remember every mistake from this one', 'you start again as a stranger to everyone you love', 'it\'s exactly the same life'] },
    { text: 'You can trade lives with anyone for a year, but ___.', ask: DEAL, ideas: ['they get your life too', 'you can\'t tell anyone it\'s you', 'you can\'t choose who'] },
    { text: 'You\'ll never age past 30, but ___.', ask: DEAL, ideas: ['everyone you love still does', 'you have to move every ten years', 'you can never have a birthday party again'] },
    { text: 'Your pet can talk, but ___.', ask: DEAL, ideas: ['it only ever complains', 'it tells everyone your secrets', 'it can only say one sentence, forever'] },
    { text: 'You\'ll always know when someone is lying, but ___.', ask: DEAL, ideas: ['you can never lie yourself', 'it hurts every time', 'you\'ll know about every white lie too'] },
    { text: 'You can master any instrument instantly, but ___.', ask: DEAL, ideas: ['you can only play it in public', 'it\'s always the bagpipes', 'you can never play for yourself'] },
    { text: 'You\'ll have a perfect memory, but ___.', ask: DEAL, ideas: ['you remember every awkward moment too', 'you can never forget an insult', 'you lose the ability to daydream'] },
    { text: 'You can spend a day as the opposite of who you are, but ___.', ask: DEAL, ideas: ['everyone will remember it', 'you might prefer it', 'you don\'t get to choose the day'] },
    { text: 'You get to meet any historical figure, but ___.', ask: DEAL, ideas: ['they\'re awful in person', 'you can only talk about the weather', 'they come home with you for a month'] },
    { text: 'You never have to sleep again, but ___.', ask: DEAL, ideas: ['you can never dream either', 'you feel slightly tired forever', 'everyone else still sleeps eight hours'] },
    { text: 'You\'ll always have exactly enough money, but ___.', ask: DEAL, ideas: ['never a cent more', 'you can never give any away', 'you\'ll never know how much that is'] },
    { text: 'You\'ll never be lonely again, but ___.', ask: DEAL, ideas: ['you\'ll never be alone either', 'it\'s always the same person', 'you can never choose your company'] },
    { text: 'You can read every book ever written in a day, but ___.', ask: DEAL, ideas: ['you can never read for fun again', 'you know every ending to every story', 'you forget them all by next week'] },
    { text: 'You\'ll be completely happy, but ___.', ask: DEAL, ideas: ['you\'ll never achieve anything else', 'everyone around you knows why', 'it\'s because you\'ve stopped caring'] },
    { text: 'You can bring back one extinct animal, but ___.', ask: DEAL, ideas: ['it lives in your backyard', 'it\'s a mosquito the size of a cat', 'you have to look after it alone'] },
    { text: 'You get the house of your dreams, but ___.', ask: DEAL, ideas: ['it\'s in a town where you know no one', 'it\'s always just a little too cold', 'your ex lives next door'] },
    { text: 'You\'ll never get lost again, but ___.', ask: DEAL, ideas: ['you\'ll never discover anything by accident', 'a voice narrates every turn you take', 'only if you walk everywhere'] },
    { text: 'You can taste colours, but ___.', ask: DEAL, ideas: ['grey tastes like old socks', 'you can never turn it off', 'everything you eat tastes beige'] },
    { text: 'Your dreams come true every night, but ___.', ask: DEAL, ideas: ['so do your nightmares', 'only the boring ones', 'you can never wake up early'] },
    { text: 'You\'ll be famous after you die, but ___.', ask: DEAL, ideas: ['completely unknown until then', 'for something you never actually did', 'nobody will spell your name right'] },
    { text: 'You can fix one thing about the world, but ___.', ask: DEAL, ideas: ['something else breaks', 'nobody will know it was you', 'you have to decide right now'] },
    { text: 'You\'ll know exactly what to do with your life, but ___.', ask: DEAL, ideas: ['you won\'t like the answer', 'you can\'t change your mind', 'you find out when you\'re 80'] },
    { text: 'You can freeze one moment and stay in it forever, but ___.', ask: DEAL, ideas: ['nobody else in it knows', 'you can never leave', 'it can\'t be the moment you\'re thinking of'] },
    { text: 'You can breathe underwater, but ___.', ask: DEAL, ideas: ['you can\'t breathe on land on Tuesdays', 'you\'re terrified of fish', 'only in the bath'] },
    { text: 'You\'ll never be cold again, but ___.', ask: DEAL, ideas: ['you\'ll always be slightly too warm', 'you can never enjoy a cold drink', 'you can never wear a jumper'] },
    { text: 'You can understand every animal, but ___.', ask: DEAL, ideas: ['they\'re all extremely rude', 'they only talk about food', 'you can never eat meat again'] },
    { text: 'You\'ll have the perfect partner, but ___.', ask: DEAL, ideas: ['they\'re chosen by your mother', 'you meet them when you\'re 70', 'they think you\'re just okay'] },
    { text: 'You\'ll always win at board games, but ___.', ask: DEAL, ideas: ['no one will ever play with you', 'you\'ll never know if it was skill', 'you have to gloat every time'] },
    { text: 'Would you want to know how your life turns out if ___?', ideas: ['you couldn\'t change any of it', 'it\'s mostly ordinary', 'you had to read it all in one night'] },
    { text: 'Would you give up the internet forever if ___?', ideas: ['you got $10 million', 'everyone you know did too', 'you got back every hour you\'ve ever wasted online'] },
    { text: 'Would you move to Mars if ___?', ideas: ['you could never come back', 'your family came too', 'you\'d be the first person to live there'] },
    { text: 'Would you swap bodies with your best friend for a week if ___?', ideas: ['you had to keep their job', 'they could read your messages', 'neither of you could tell anyone'] },
    { text: 'Would you live in a world without lies if ___?', ideas: ['you could never lie either', 'every compliment had to be honest', 'everyone could hear your thoughts'] },
    { text: 'Would you live forever if ___?', ideas: ['no one else did', 'you could never have children', 'you had to spend it on Earth'] },
    { text: 'Would you choose to forget your first love if ___?', ideas: ['you\'d never feel heartbreak again', 'you\'d forget how it felt to fall in love', 'they\'d still remember you'] },
    { text: 'Would you go back to school for a year if ___?', ideas: ['you had to sit your exams again', 'your old classmates were there too', 'you could keep everything you know now'] },
    { text: 'Would you give up music forever if ___?', ideas: ['you could never feel sad again', 'you\'d be paid a million dollars', 'everyone in the world did too'] },
    { text: 'Would you tell your best friend a hard truth if ___?', ideas: ['it might end the friendship', 'they\'d never find out otherwise', 'it would save them from a big mistake'] },
    { text: 'Would you raise a tiger cub if ___?', ideas: ['it grows up thinking you\'re its mum', 'you have to live in the jungle', 'it\'s guaranteed to never bite you'] },
    { text: 'Would you live without a phone for a year if ___?', ideas: ['your friends could only reach you by letter', 'you\'d get $100,000', 'you lost every photo you\'ve ever taken'] },
    { text: 'Would you let a robot make all your decisions if ___?', ideas: ['it was always right', 'you couldn\'t override it', 'nobody would know'] },
    { text: 'Would you take a pill to never feel fear if ___?', ideas: ['you\'d never feel excitement either', 'it\'s permanent', 'it made you a bit reckless'] },
    { text: 'Would you choose to be born 100 years in the future if ___?', ideas: ['you\'d never meet anyone you know now', 'you didn\'t know what the world is like', 'you\'d lose all your memories'] },
    { text: 'Would you stop time for a whole year if ___?', ideas: ['you aged a year while everyone else didn\'t', 'you had to spend it alone', 'you could go anywhere you liked'] },
    { text: 'Would you live in a tiny house forever if ___?', ideas: ['it was on a beautiful beach', 'it was free', 'you couldn\'t have guests'] },
    { text: 'Would you give up your favourite food forever if ___?', ideas: ['you never had to cook again', 'you\'d be paid $50,000', 'it saved a stranger\'s life'] },
    { text: 'Would you never speak again if ___?', ideas: ['you could write anything instantly', 'you\'d always be understood', 'everyone you love learned sign language'] },
    { text: 'Would you choose being happy over being remembered if ___?', ideas: ['you could only have one', 'being remembered meant being misunderstood', 'no one would know which you chose'] },
    { text: 'Would you live your life over again exactly the same if ___?', ideas: ['you could keep your memories this time', 'nothing could be changed', 'you got to skip one year'] },
    { text: 'Would you read your partner\'s diary if ___?', ideas: ['they\'d never find out', 'they asked you to', 'it was about you'] },
    { text: 'Would you swap your sense of smell for perfect eyesight if ___?', ideas: ['you could never taste food properly again', 'it was permanent', 'you could see in the dark too'] },
    { text: 'Would you take a one-way trip to anywhere in the universe if ___?', ideas: ['you\'d see things no one has ever seen', 'you couldn\'t take anyone with you', 'you\'d have a year to say goodbye'] },
    { text: 'Would you choose your own name again if ___?', ideas: ['you had to keep it forever', 'your parents had to use it', 'you had to pick in one minute'] },
    { text: 'Would you give up holidays forever if ___?', ideas: ['you only worked four days a week', 'every weekend was three days', 'you\'d be rich by 40'] },
    { text: 'Would you trade ten years of your life for perfect health if ___?', ideas: ['the other years were guaranteed happy', 'you didn\'t know which ten', 'no one would know'] },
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
