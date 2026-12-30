# Contributing

Summaries and code written with AI are welcome, if the person who sends them checked the result and can say what changed.

- **To write the summary of a lesson,** read on.
- **To correct a mistake in a summary,** press the link at the end of its page on the site, or edit its file in `content/lessons/`. Say at which time in the recording one can hear that you are right.
- **To change the code,** go to [the last part](#changing-the-code).

You can write to us in Hebrew or in English. The summaries are in Hebrew.

## Writing a summary

A lesson that waits for its summary is an open issue with the label `summary`. Say in a comment that you are taking it. If you work by the skill of [code-gemach](https://github.com/sagi770/code-gemach), your agent writes that comment, after you saw it.

1. Read [docs/GUIDE.md](docs/GUIDE.md). It says what goes into a summary, and shows the format.
2. Read the whole transcript, `content/transcripts/<id>.txt`. Your AI tool can write the draft from it. Some libraries keep their transcripts closed. Then the task says how to get it. Put it in that folder, where Git ignores it, and don't post its text anywhere.
3. Write one file, `content/lessons/<id>.md`. Nothing else changes.
4. Run the check. It needs only [Node](https://nodejs.org) 22 or newer, and no `npm install`:

   ```bash
   npm run check -- <id>
   ```

5. Let an agent that didn't write the summary compare it with the transcript. Once is enough. If you work by the skill of [code-gemach](https://github.com/sagi770/code-gemach), its review by a fresh agent is this step. If not, `npm run summarize -- <id> --compare` does it with Claude Code or Codex, and corrects what it finds. With another tool, open a new session and ask for the same. The usual mistake is a conclusion that lost its condition, and whoever wrote it doesn't see that.
6. Pick three of the conclusions, and read in the transcript what was said at their times, and the question before it. Is every condition there? Often it is in the question. This part is yours, and not your agent's.
7. Open a pull request. Say which three you compared, and what you weren't sure of. Write `Fixes #` and the number of the issue, so that the task closes by itself.

Then somebody who knows the lesson reads it, and only after that it appears on the site.

## What we can't take

- A conclusion that wasn't said in the lesson, even a right one. The summary tells what was said. It doesn't decide halacha, and it doesn't choose between opinions.
- A change in the words of a source.
- The name of a listener, or anything private. If something private was left in a transcript, please don't write in the issue or in the pull request what it says. Write only the lesson and the time, and the owner takes it out.
- Recordings, and exports of a WhatsApp group. They stay on the computer of the owner.

## Changing the code

```bash
npm ci
npm run verify          # the content, lint, the types, the tests and the check of the summaries
npm run test:pipeline   # the Python part. It needs uv and ffmpeg
```

- [CLAUDE.md](CLAUDE.md) explains how the project is built, and [docs/DECISIONS.md](docs/DECISIONS.md) says why things are as they are.
- `README.md` and `README.he.md` change together. They have the same structure and the same facts.
- The code is under the [MIT license](LICENSE), and so is what you send.
