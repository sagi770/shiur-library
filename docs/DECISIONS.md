# Decisions

Why things are as they are, and what was measured. New decisions go to the part they belong to, with their reason. Facts about other services were checked on 28 December 2026, unless another date is given.

## Where the numbers come from

This tool comes from a private library: 67 recordings of one Gemara lesson, 88 hours, over two years. Everything below that is called "measured" was measured there. That library isn't public, so nobody can check the numbers from here. Measure again when you change something that they explain.

The example lessons in this repository were written for it. No text, name or recording of the private library is here.

## One repository is one library

- **The lessons, their summaries and the code of the site sit together.** A volunteer clones one repository and has everything: the transcript, the guide and the check. A correction is an ordinary pull request.
- **It is a template and not a package.** Everybody has their own subjects, colors and kinds of lessons, and can change the files. The price is that an update of the tool doesn't come by itself.
- **The first real recording removes the example lessons,** with the permission to publish them and the address of their repository, because neither belongs to the new library.
- **`content/catalog.json` has a line for every recording.** A change is easy to see, and two people who work on different lessons don't get in each other's way.

## What stays on the owner's computer

- **There are two texts of every lesson.** The full one is in `work/`, which Git ignores. `content/transcripts/` gets a copy without the private parts, and only after the owner approved it. So a mistake in one place doesn't publish anything.
- **Nothing is shared before `library.json` says who agreed.** The tool can't know whether it is true. It makes sure that somebody asked.
- **The transcripts can stay closed.** The owner of the second library wants to publish the summaries, and not every word that was said. One sentence in `library.json` says how a volunteer gets a transcript. It then lies in the same folder as in an open library, so the guide, the check and the comparison work as they are. A `.gitignore` in that folder keeps it out of Git, also in the copy of a volunteer. The price is that GitHub checks only the format of a summary. The owner has the transcript, and compares on their own computer before they merge.
- **A person has to read the text.** People say private things in the middle of a sentence about something else. This was measured in the private library, against the parts that AI agents had marked there while they read every transcript. Nobody listened to all the recordings after them, so the real share may be lower:

  | Who looks | What it finds |
  |---|---|
  | A list of words, `npm run review` | 18% of the private parts |
  | `gemma4:12b` on a Mac, `npm run review -- --ask` | 30 of 36 passages that held one. It also marked 6 of 24 that didn't |

  So both are only a help, and the studio says so next to the marks. There are also no rules for lessons in which people asked not to be recorded at all: that is for the owner to decide.
- **A model that keeps growing is let go in between.** `gemma4:12b-mlx`, the version for Apple's chips, took 0.7 GB more for every question that it was asked, in Ollama 0.40. After 13 lessons it took 52 GB, on a computer with 64 GB. Now `npm run review` looks at its size after each question. Above 3 GB more than at the start it is let go, and Ollama loads it again for the next one.
- **A turn that touches a private part goes out whole.** A time has seconds and not parts of words, so half a sentence could stay behind. The lines are short for the same reason: little is lost with each one.
- **A cut that comes later takes the summary off the site too.** The summary was written from the older text, so what was cut may be in it. It moves to `work/summaries/`, and the lesson waits for a new one.
- **AI agents don't read `work/`.** What an agent reads goes to the company that runs it. An agent works here in one of two ways, and each has its own lock:
  - **`npm run summarize` gives the agent a folder of its own,** outside the library. It holds the guide, the approved transcript, the list of lessons and the summaries that are there already. Only the one summary comes back from it. Claude Code may read that folder, write that file and run two commands. Codex can read neither `work/` nor the owner's home folder, opens no site but Sefaria, and doesn't get the services that are connected to the account. Both were asked to get out. Claude Code tried twelve ways, by commands, by its file tools and by changing the scripts, and all were refused. The limits of Codex were tried with its own `codex sandbox`, and they held.
  - **Whoever opens the library itself in Claude Code** works next to `work/`, and `.claude/settings.json` closes that folder. A rule for the file tools alone wasn't enough, because `cat work/*/*.txt` went around it. So commands run in Claude Code's sandbox, where every program is refused. Seven ways to read a file were tried on a Mac, and all were refused. The sandbox doesn't exist on Windows, and on Linux it needs `bubblewrap` and `socat`. Without it, only the rule for the file tools is left.

  Every other agent that opens the library itself has only the rule in [CLAUDE.md](../CLAUDE.md).
- **Names of recordings are published,** if a person gave them. Names that WhatsApp or a phone gave (`PTT-20261201-WA0003`) say nothing, and stay out.

## Bringing recordings

- **Google Drive without an account or a key.** The list of files comes from the plain page that Google gives for showing a folder inside another site. A key would mean a Google Cloud project for everybody who wants to try. The page isn't a documented service, so one day it may change. Then the tool says so, and a ZIP file from Drive still works.
- **The date is the address of a lesson,** so it matters. It is taken from the first of these that is there: the message in the group, the name of the file, the recording itself, the day on which the file was saved. The table says which one it was. When two of them disagree, it says that too.
- **Hebrew dates are read by a calculation in the code,** without a package. It was compared with a known calendar for 22,280 days, and there was no difference.
- **A recording is known by its sound,** and not by its name. So the same lesson from Drive and from the group comes in once.
- **A file without an extension is opened to see what it is.** In the Drive folder of the second library, 8 of 27 recordings had no extension, and the import left them out without a word. Now their first bytes tell, and at the end the import says how many files it left out, and of what kind.
- **Less than 5 minutes stays out.** A group is full of voice messages.
- **WhatsApp gives only the most recent media** when a chat is exported ([source](https://faq.whatsapp.com/1180414079177245/?cms_platform=android)). An old group needs its first recordings from another place.

## Transcription

- **On the computer of the owner.** The recordings hold everything that is private, before anybody could take it out. It also costs nothing.
- **The Hebrew model of [ivrit.ai](https://www.ivrit.ai)** (Whisper large-v3-turbo), and Nemotron 3 Diarization by NVIDIA for the voices. Both run on the graphics part of a Mac with an Apple chip. Measured on a Mac mini with an M5 Pro and 64 GB: a lesson of 89 minutes took 282 seconds alone. Two lessons of 82 minutes took 291 seconds together.
- **Four settings that made the text better,** each found by comparing texts of the same recording:
  - Long pauses are cut out first. Whisper invents sentences in silence.
  - What is left goes in as one recording. Piece by piece, it filled up the end of every piece with noise.
  - The limit at which Whisper thinks that it is repeating itself is 2.8, not 2.4. Ordinary Hebrew measures 2.1 and at times passes 2.4, and then good text was replaced by nonsense.
  - No list of names as a hint. With one, whole sentences disappeared.
- **The person who talks the most is the teacher.** The others are numbers. Nobody's voice is compared with anything, and no names are guessed.
- **Aramaic and names come out by their sound.** `content/terms.json` corrects what is wrong in every lesson, and each summary has its own corrections. The site shows the corrected text.
- **Not measured:** how many words are wrong. That needs a text that a person wrote down, and there isn't one.

## Summaries

- **One lesson, one agent, one file.** An agent that starts fresh reads the whole transcript. With several lessons in one run, the later ones get shorter.
- **Claude Opus is the default.** On the same lesson it found 23 questions, and Claude Sonnet found 12.
- **The guide asks for every question.** Its first version asked only for "the questions", and the summary of an 82-minute lesson had 8. After the change, the same lesson got 28.
- **What usually goes wrong: a condition is missing.** The lesson says "in this case, on this opinion", and the summary says it about everything.
  - In the private library, 639 lines with conclusions were compared with the transcripts after they were written. 45 were corrected, most of them for a missing condition or a missing name of an opinion.
  - In the summary of 82 minutes, another agent compared the conclusions and the answers with the transcript. 10 of the 11 conclusions were right, and all 36 answers. The one conclusion that wasn't had lost its condition. Four questions that were asked in the lesson were missing.

  The check can't find a missing condition, because every word in such a line was really said.
- **So a second agent compares every summary with its transcript.** It starts fresh, reads the transcript before it opens the summary, and corrects what is wrong. Whoever wrote a summary doesn't see what is missing in it.
  - It was tried on two of the example lessons, with five mistakes that were put in on purpose and that the check doesn't notice: a condition that was taken out of three conclusions, a "not necessarily" that became "not", and a question that was deleted. It found and corrected all five. What was right it left as it was.
  - It also compared a summary of the 82-minute lesson, right after another agent had written it. It gave 4 of the 12 conclusions back a condition or the name of the one who holds the opinion, and added 7 questions to the 26 that were there. Ten of its changes were checked against the transcript, and they were right. The writing took 3.9 minutes and $2.03 at API prices, and the comparison 2.4 minutes and $1.20.

  It costs a little more than half of the writing. `--once` leaves it out, and `--compare` runs it alone. A person who knows the lesson still has to read the summary.
- **The check finds what can't be right.** A quote has to be in the transcript around its time: at least 65% of its words, in their order. In 230 real quotes the lowest was 67%. The same quotes held against another lesson: one of 230 passed. It also finds times after the end, parts of the lesson that are skipped, and a summary that is much too short.
- **A quote without its "לא" says the opposite,** and still has most of its words. So the check also compares where "לא" and "אין" stand. None of the 230 real quotes was refused for that. When one was taken out of a quote, the check noticed it in 103 of 129 tries. When one was put in, in 201 of 207.
- **The agent gets only two commands,** and no plugins, connected services or servers that the owner uses for other work. A transcript is text that strangers spoke, so nothing in it may become an instruction.

## Volunteers

- **Through issues in the library's own repository.** They work without any other service. [code-gemach](https://github.com/sagi770/code-gemach) is a list of such tasks, for people who have spare capacity in their AI plan.
- **Every lesson has an issue and a pull request of its own.** With one issue for the whole library, the first volunteer would take all of it, and nobody could see what is left. (Decided on 30 December 2026.)
- **More than five lessons get one issue above them.** Five is what code-gemach lists one by one. Above that the whole library is one item there, and its link leads to this issue. The tasks are sub-issues, so GitHub shows by itself what is done. It takes up to 100.
- **What is limited is how many are in work, not how many are open.** Somebody has to read every summary, so five at once is the most, and code-gemach watches over it (`max_active`). Before that, at most five tasks were open at a time.
- **The text of the issue above the tasks has no numbers in it,** because they would be wrong the next day. The tool changes this text only if it wrote it. What somebody edited on GitHub stays.
- **It gets the sentence for volunteers only when code-gemach leads to it.** Before that the sentence would send an agent to a list that doesn't know the library, and the agent would stop.
- **The text of a task is in Hebrew,** with one line in English at the end. Whoever takes it has to read the lesson, so they read Hebrew. In a rehearsal of the first task, with the title and the rules in English and the opening in Hebrew, the agent of the volunteer couldn't tell in which language to answer. It chose English, and had to translate every text for the person it worked for.
- **One comparison by an agent that didn't write the summary is enough.** The rules of code-gemach ask for such a review too. A second one would cost the volunteer the same again ($1.20 for the lesson of 82 minutes), so the task and CONTRIBUTING.md say that once is enough.
- **The volunteer compares three conclusions with the transcript,** and so every conclusion has its time. They may not know the subject, but they can see whether a condition is there. Somebody who knows the lesson approves the summary after that.
- **The template of a pull request starts with `Fixes #`.** Without it, the task stays open after its summary was merged. The first rehearsal had to add that line by itself.
- **Nothing to install.** The check and the sources need only Node, so a volunteer doesn't run a stranger's packages.
- **`npm run tasks` sends nothing.** The owner reads the texts first. `--open` sends them, in the owner's name.

## The studio

- **A page on this computer, because the main work is listening.** Whoever takes out private parts has to hear the recording from any line. That doesn't work in a terminal.
- **Nobody else can open it.** The server answers only this computer, only to a page with the key that it made when it started, and only when the request comes from its own address. Other pages in the same browser can send requests to it too, so the address alone isn't enough.

## The site

- **Static files.** No server, no database, no account and no cost. The search runs in the browser. It loads its list only when somebody searches.
- **`npm run dev` answers only this computer.** What it shows wasn't read yet.
- **Everything has its time.** A summary by AI can be wrong, so each question, source and quote opens the transcript at its minute.
- **Built with 330 lessons to see that it holds:** 153 MB of files, and a search list of 10.6 MB. With 66 lessons it is 30 MB and 2.1 MB.

## Not tried yet

- The transcription on Windows, on Linux and on Macs without an Apple chip.
- `npm run summarize -- --with codex` on a full lesson. It wrote and compared an example lesson of two minutes. Every summary that was measured above was written by Claude Code.
- `npm run summarize` on Windows and on Linux, and the sandbox of Claude Code on Linux.
