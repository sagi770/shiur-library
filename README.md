# shiur-library

[עברית](README.he.md)

**Turns recorded lessons into a website where people can find what was said.**

Years of lessons sit in a Google Drive folder or in a WhatsApp group. Nobody can search them, and nobody remembers in which recording a question was answered. Give this tool the link to the folder, or the ZIP file of the group, and it makes a website out of them. Every lesson gets a page with its questions, answers, sources and conclusions, and with the text of the recording next to them. Everything has its time in the recording.

**[See an example library](https://sagi770.github.io/shiur-library/)**

- **The transcription runs on your computer.** The tool sends the recordings nowhere.
- **You decide what is published.** The text stays on your computer too, until you have read it and taken out what is private.
- **An AI agent writes the summaries.** It can be one that you already use, Claude Code or Codex. Or ask volunteers for help, through [code-gemach](https://github.com/sagi770/code-gemach).

The website and the studio are in Hebrew, and so are the lessons that it was made for.

![The home page of the example library: a search box, and a shelf with a book for every lesson](docs/images/home.png)

![The page of one lesson: its question, the idea that answers it, a short summary, and the chapters with their times](docs/images/lesson.png)

The three lessons in this repository are an example. They were written for it, and a computer voice reads them. They leave when your first recording comes in, and the name of the example leaves with them.

## What you need

| For | What |
|---|---|
| Everything | [Node](https://nodejs.org) 22 or newer, and [Git](https://git-scm.com) |
| Bringing the recordings and transcribing them | [uv](https://docs.astral.sh/uv/getting-started/installation/) and [ffmpeg](https://ffmpeg.org/download.html). On a Mac with Homebrew: `brew install uv ffmpeg` |
| Writing the summaries yourself | [Claude Code](https://claude.com/claude-code) or [Codex](https://openai.com/codex), with your own account |
| Help with finding private parts | [Ollama](https://ollama.com) with a model such as `gemma4:12b`. You can do without it |
| Asking volunteers for help | GitHub's [`gh`](https://cli.github.com) |

It was built and tried on a Mac with an Apple chip. On Windows, on Linux and on older Macs another program does the transcription (faster-whisper), and it doesn't tell the speakers apart. Nobody has tried it there yet.

## Start

1. Press **Use this template** at the top of this page, and make a repository for your library. It can be private until you are ready.
2. Clone it, and open the studio:

   ```bash
   git clone https://github.com/YOU/YOUR-LIBRARY
   cd YOUR-LIBRARY
   npm install
   npm run studio
   ```

The studio is a page in your browser that only your computer can open. It goes through the five steps below with you, and shows what waits in each of them.

**Do you work with an AI agent?** Open the folder in Claude Code or Codex and write what you want, for example: "Make a library out of this folder: LINK". [CLAUDE.md](CLAUDE.md) tells it what to do, and where it has to stop and ask you.

## The five steps

Everything that the studio does is also a command. `npm run status` says how far every lesson has come, and what comes next.

### 1. Bring the recordings

```bash
npm run import -- "https://drive.google.com/drive/folders/..."
npm run import -- "/path/to/WhatsApp Chat.zip"
```

It takes a link to a Google Drive folder, a ZIP file or a folder on your computer.

- **Google Drive:** the folder has to be open to everybody who has the link. If you don't want that, or if somebody shared the folder only with you, download it from Drive as a ZIP file, and import that. A big folder comes as several ZIP files, and you can give them all in one command.
- **WhatsApp:** on your phone, find Export chat in the menu of the group, and include the media. WhatsApp adds [only the most recent media](https://faq.whatsapp.com/1180414079177245/?cms_platform=android). If the first lessons are missing, put them in a folder and import that too.
- The dates come from the chat, from the names of the files (Hebrew dates too) and from the recordings. Each one says where it is from, and you can correct it in the studio.
- Recordings shorter than 5 minutes are left out, because groups are full of voice messages. `--min-minutes 2` changes that.
- Run `npm run import` again to bring what is new. A recording that came in twice stays there once.

### 2. Transcribe

```bash
npm run transcribe
```

The first time, it downloads the models: about 1.8 GB. From then on it needs no network. A lesson of 89 minutes took less than 5 minutes on a Mac mini with an M5 Pro. You can stop it at any time, and what is ready stays.

### 3. Read, take out what is private, and share

Do this in the studio: it plays the recording from every line, and one click takes a line out. The commands are `npm run review` and `npm run share`.

![The studio: the transcript line by line. A line about somebody's health is marked, and it was taken out](docs/images/review.png)

The people in this picture are made up.

People talk in lessons about their health, their money and their family. **The marks in the studio are only a help, and somebody has to read the whole text.** In the library that this tool comes from, a search for words found only 18% of the private parts. A language model on the same computer found 30 of the 36 passages it was tried on.

Nothing can be shared until `library.json` says who agreed to publish the lessons, and when.

**The transcripts can stay closed,** so that only the summaries are public. Write one sentence, in the studio or in `library.json` under `transcripts`: how somebody who summarizes gets a transcript from you. From then on Git ignores `content/transcripts/`, and the tasks for volunteers have that sentence instead of the text. GitHub can't compare a summary with a text that it doesn't have. So before you merge one, do it on your computer: `gh pr checkout <number>`, and then `npm run check -- <id>`.

### 4. Summarize

```bash
npm run summarize
```

Your agent reads each shared transcript, and writes the summary by [docs/GUIDE.md](docs/GUIDE.md). Then two others look at it. A check compares every quote and every time with the transcript, and what fails goes back to the agent. After that a second agent, which didn't write the summary, compares it with the transcript. It looks for conclusions that lost their condition and for questions that are missing, and corrects them.

For a lesson of 82 minutes, Claude Opus took about 6 minutes for both parts, and used about $3.20 at the prices of the API. If you have a plan, it counts there.

Even so, a summary can be wrong. Read it before you publish. See [what usually goes wrong](docs/DECISIONS.md#summaries).

**Or ask for help.** Many people have an AI plan that they don't use up.

```bash
npm run tasks                                    # writes a task for every lesson that waits. Nothing is sent
npm run tasks -- --open                          # opens them as issues in your repository
npm run tasks -- --gemach "/path/to/code-gemach" # writes the files that list them in code-gemach
```

A volunteer picks a task, their agent writes the summary, they compare it with the transcript, and you get a pull request. You, or somebody who knows the lesson, approve it. [CONTRIBUTING.md](CONTRIBUTING.md) is what they read. The rules of code-gemach say which lessons it can list.

When more than five lessons wait, `--open` also makes one issue that stands above all the tasks. You send people there, and it shows what is done. In code-gemach the whole library is then one item. The agent of a volunteer takes the next lesson that is free, and at the end it offers another one. After your library is listed there, run `npm run tasks -- --open` once more, and the issue gets the sentence that volunteers paste. Up to five lessons can be in work at once. If that is too many for you, change `max_active` in the file that you send to code-gemach.

### 5. Publish

`npm run dev` shows the site on your computer. `npm run build` makes it in the folder `out/`: plain files, for any web host. Two ways that cost nothing:

- **GitHub Pages,** for a public repository. In your repository choose Settings, then Pages, and set the source to GitHub Actions. Then go to Actions, choose "Publish on GitHub Pages", and press Run workflow. Do that again after every change.
- **Vercel,** also for a private repository. [Import the repository](https://vercel.com/new) and press Deploy. From then on every push is published. The free plan is for personal use that isn't commercial.

The site has no password: whoever has its address can read all of it. If your library has to stay closed, set that up at the web host.

The line at the bottom of the site that says who built the tool is `credit` in `library.json`. You may delete it.

## What leaves your computer

| What | Where it is |
|---|---|
| The recordings, the WhatsApp chat and the full transcripts | Only in `work/`, which Git ignores |
| A transcript that you shared, without the parts that you took out | In your repository and on the site. If the transcripts are closed, only with whoever got it from you |
| The names and the dates of the recordings | In your repository and on the site, so don't leave the name of a private person in them |
| What you write in `library.json`: who agreed, and who approves the summaries | In your repository, and who agreed also on the site |
| What your agent reads while it writes a summary | At the company of that agent. It works in a folder of its own, which holds the shared transcript and not the full one |
| What an agent reads when you open the whole library in it | At its company too. The settings in this repository keep Claude Code out of `work/`, on Windows only in part. Other agents are only told not to read it |

**What was pushed once stays in the history of the repository,** also after you delete it. Read first, and push afterwards.

## Whose lessons are they

The code is under the [MIT license](LICENSE). The license doesn't cover lessons. They belong to whoever gave them, so ask before you publish: for the recording to be turned into text, for the summary, and for a public website. Write the answer in `library.json`. It is shown on the site.

The summaries tell what was said in a lesson. They don't decide halacha.

## The parts it stands on

| Part | License |
|---|---|
| [ivrit.ai](https://www.ivrit.ai)'s Hebrew model for Whisper large-v3-turbo, through [MLX](https://github.com/ml-explore/mlx-examples) or [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | Apache 2.0, MIT |
| [Nemotron 3 Diarization](https://huggingface.co/mlx-community/Nemotron-3-Diarization) by NVIDIA, which tells the voices apart | OpenMDW 1.1 |
| [Silero VAD](https://github.com/snakers4/silero-vad), which finds where people speak | MIT |
| [Sefaria](https://www.sefaria.org), where `npm run source` finds a source to quote | Each book has its own, and the command prints it |

[docs/DECISIONS.md](docs/DECISIONS.md) says why things are as they are, and what was measured.
