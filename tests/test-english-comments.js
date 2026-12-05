// ═══ v58: the English-comments guard ═══
// Comments in src/ must be English (owner decision, 5/12). Arabic stays where it IS the product:
// string literals (STR, CHANGELOG, samples), regex matching patterns, and Arabic quotes inside
// «» in English comments (they always quote a user-facing string). The check strips string
// literals, then flags Arabic in any comment part of the line.

test('الحارس: مفيش تعليقات عربية في src/ (النصوص والأنماط مستثناة)', function () {
  var STRIP = /'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  var AR = /[\u0600-\u06FF]/;
  var src = __repoFiles.filter(function (f) { return f.name.indexOf('src/') === 0; });
  expect(src.length).toBeGreaterThanOrEqual(25);
  var offenders = [];
  src.forEach(function (f) {
    f.body.split('\n').forEach(function (line, i) {
      var bare = line.replace(STRIP, '');            // code strings gone
      var idx = bare.indexOf('//');                  // a line comment?
      var commentPart = idx >= 0 ? bare.slice(idx)
        : /^\s*(?:\/\*|\*)/.test(bare) ? bare : '';  // or a block-comment line
      commentPart = commentPart.replace(/«[^»]*»/g, '');   // quoted UI strings are fine
      if (AR.test(commentPart)) offenders.push(f.name + ':' + (i + 1));
    });
  });
  if (offenders.length)
    throw new Error('Arabic comments in: ' + offenders.slice(0, 5).join(', ') +
      (offenders.length > 5 ? ' (+' + (offenders.length - 5) + ' more)' : ''));
});
