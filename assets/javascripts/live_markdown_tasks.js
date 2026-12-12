/*
 * Checklist boxes in an issue's description can be ticked on the issue page. Changes wait in a bar under the
 * description and are saved together, as one update in the issue's history.
 * Copyright (c) 2026 rick barrette, MIT License
 */
(function () {
  function init() {
    var cfg = document.getElementById('live-markdown-tasks');
    var wiki = document.getElementById('issue_description_wiki');
    if (!cfg || !wiki) return;

    // Boxes inside a nested wiki block (e.g. an included page) are not this description's
    var boxes = Array.prototype.filter.call(wiki.querySelectorAll('input.task-list-item-checkbox'), function (b) {
      return b.closest('.wiki') === wiki;
    });
    if (boxes.length !== Number(cfg.dataset.count)) return;

    var text = JSON.parse(cfg.dataset.text);
    var original = boxes.map(function (b) { return b.checked; });

    var bar = document.createElement('div');
    bar.className = 'live-markdown-tasks-bar';
    bar.hidden = true;
    bar.innerHTML = '<span class="live-markdown-tasks-count"></span>' +
      '<input type="text" class="live-markdown-tasks-note">' +
      '<button type="button" class="live-markdown-tasks-save"></button>' +
      '<a href="#" class="live-markdown-tasks-cancel"></a>' +
      '<span class="live-markdown-tasks-error"></span>';
    var count = bar.querySelector('.live-markdown-tasks-count');
    var note = bar.querySelector('.live-markdown-tasks-note');
    var save = bar.querySelector('.live-markdown-tasks-save');
    var cancel = bar.querySelector('.live-markdown-tasks-cancel');
    var error = bar.querySelector('.live-markdown-tasks-error');
    note.placeholder = text.note;
    save.textContent = text.save;
    cancel.textContent = text.cancel;
    wiki.parentNode.insertBefore(bar, wiki.nextSibling);

    function changes() {
      var out = {};
      boxes.forEach(function (b, i) { if (b.checked !== original[i]) out[i] = b.checked ? '1' : '0'; });
      return out;
    }

    function refresh() {
      var n = Object.keys(changes()).length;
      bar.hidden = n === 0;
      count.textContent = (n === 1 ? text.changes.one : text.changes.other).replace('%{count}', n);
      error.textContent = '';
    }

    boxes.forEach(function (b) {
      b.disabled = false;
      b.classList.add('live-markdown-task-editable');
      b.addEventListener('change', refresh);
      // Clicking the item's text ticks its box too
      var li = b.closest('li');
      if (li) li.addEventListener('click', function (e) {
        if (e.target === b || e.target.closest('a, input, button, label') || e.target.closest('li') !== li) return;
        if (window.getSelection && String(window.getSelection())) return;
        b.checked = !b.checked;
        refresh();
      });
    });

    cancel.addEventListener('click', function (e) {
      e.preventDefault();
      boxes.forEach(function (b, i) { b.checked = original[i]; });
      note.value = '';
      refresh();
    });

    note.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); save.click(); }
    });

    save.addEventListener('click', function () {
      var token = document.querySelector('meta[name="csrf-token"]');
      save.disabled = true;
      fetch(cfg.dataset.url, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'X-CSRF-Token': token ? token.content : ''
        },
        body: JSON.stringify({ digest: cfg.dataset.digest, changes: changes(), notes: note.value })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(data.error || text.failed);
          window.removeEventListener('beforeunload', warn);
          window.location.reload();
        });
      }).catch(function (err) {
        save.disabled = false;
        error.textContent = err.message || text.failed;
      });
    });

    function warn(e) {
      if (!bar.hidden) { e.preventDefault(); e.returnValue = ''; }
    }
    window.addEventListener('beforeunload', warn);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
