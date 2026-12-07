// Lets commit-and-tag-version keep the version in the front matter of tool.md current.
// The line it looks for: "Version: 1.2.3" in README.md (with or without bold), and
// version: "1.2.3" in the front matter of tool.md.
const LINE = /(\b[Vv]ersion:\**\s*"?)(\d+\.\d+\.\d+(?:-[\w.]+)?)/;

module.exports = {
  readVersion(contents: string): string {
    return LINE.exec(contents)?.[2] ?? '0.0.0';
  },
  writeVersion(contents: string, version: string): string {
    return contents.replace(LINE, `$1${version}`);
  },
};
