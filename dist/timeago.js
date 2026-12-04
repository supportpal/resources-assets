(function () {
  'use strict';

  const EN_US = ["second", "minute", "hour", "day", "week", "month", "year"];
  function en_US(diff, idx) {
    if (idx === 0) return ["just now", "right now"];
    let unit = EN_US[Math.floor(idx / 2)];
    if (diff > 1) unit += "s";
    return [`${diff} ${unit} ago`, `in ${diff} ${unit}`];
  }
  const ZH_CN = ["秒", "分钟", "小时", "天", "周", "个月", "年"];
  function zh_CN(diff, idx) {
    if (idx === 0) return ["刚刚", "片刻后"];
    const unit = ZH_CN[~~(idx / 2)];
    return [`${diff} ${unit}前`, `${diff} ${unit}后`];
  }
  const Locales = {};
  const register = (locale, func) => {
    Locales[locale.toLowerCase()] = func;
  };
  const getLocale = locale => {
    return Locales[(locale || "en_us").toLowerCase()] || Locales.en_us;
  };
  const SEC_ARRAY = [60,
  // 60 seconds in 1 min
  60,
  // 60 mins in 1 hour
  24,
  // 24 hours in 1 day
  7,
  // 7 days in 1 week
  365 / 7 / 12,
  // 4.345238095238096 weeks in 1 month
  12
  // 12 months in 1 year
  ];
  function toDate(input) {
    if (input instanceof Date) return input;
    const s = String(input ?? "");
    if (!isNaN(input) || /^\d+$/.test(s)) return new Date(parseInt(s));
    let tz = "";
    const normalized = s.trim().replace(/([+-]\d\d):?(\d\d)$/, (_m, h, m) => {
      tz = ` ${h}${m}`;
      return "";
    }).replace(/\.\d+/, "").replace(/-/g, "/").replace(/(\d)T(\d)/, "$1 $2").replace(/Z/, " UTC");
    return new Date(normalized + tz);
  }
  function formatDiff(diff, localeFunc) {
    const agoIn = diff < 0 ? 1 : 0;
    diff = Math.abs(diff);
    const totalSec = diff;
    let idx = 0;
    for (; diff >= SEC_ARRAY[idx] && idx < SEC_ARRAY.length; idx++) {
      diff /= SEC_ARRAY[idx];
    }
    diff = Math.floor(diff);
    idx *= 2;
    if (diff > (idx === 0 ? 9 : 1)) idx += 1;
    return localeFunc(diff, idx, totalSec)[agoIn].replace("%s", diff.toString());
  }
  function diffSec(date, relativeDate) {
    const relDate = relativeDate ? toDate(relativeDate) : /* @__PURE__ */new Date();
    return (+relDate - +toDate(date)) / 1e3;
  }
  function nextInterval(diff) {
    diff = Math.abs(diff);
    let rst = 1,
      i = 0,
      d = diff;
    for (; diff >= SEC_ARRAY[i] && i < SEC_ARRAY.length; i++) {
      diff /= SEC_ARRAY[i];
      rst *= SEC_ARRAY[i];
    }
    d = d % rst;
    d = d ? rst - d : rst;
    return Math.ceil(d);
  }
  const format = (date, locale, opts) => {
    const sec = diffSec(date, void 0);
    return formatDiff(sec, getLocale(locale));
  };
  const ATTR_TIMEAGO_TID = "timeago-id";
  function getDateAttribute(node) {
    return node.getAttribute("datetime") || "";
  }
  function setTimerId(node, timerId) {
    node.setAttribute(ATTR_TIMEAGO_TID, String(timerId));
  }
  function getTimerId(node) {
    return parseInt(node.getAttribute(ATTR_TIMEAGO_TID) || "0", 10);
  }
  const clear = tid => {
    clearTimeout(tid);
  };
  function run(node, date, localeFunc, opts) {
    clear(getTimerId(node));
    const {
      relativeDate,
      minInterval
    } = opts;
    const diff = diffSec(date, relativeDate);
    node.innerText = formatDiff(diff, localeFunc);
    const tid = setTimeout(() => {
      run(node, date, localeFunc, opts);
    }, Math.min(Math.max(nextInterval(diff), minInterval || 1) * 1e3, 2147483647));
    setTimerId(node, tid);
  }
  function render(nodes, locale, opts) {
    const nodeList = nodes instanceof NodeList ? Array.from(nodes) : Array.isArray(nodes) ? nodes : [nodes];
    nodeList.forEach(node => {
      run(node, getDateAttribute(node), getLocale(locale), {});
    });
    return nodeList;
  }
  register("en_US", en_US);
  register("zh_CN", zh_CN);
  var TimeAgo = /** @class */function () {
    function TimeAgo() {
      this.locale = 'supportpal';
    }
    TimeAgo.prototype.format = function (date) {
      return format(date, this.locale);
    };
    TimeAgo.prototype.render = function (nodes) {
      // Convert jQuery elements to array of HTMLElements
      if (nodes && typeof nodes.jquery !== 'undefined') {
        nodes = nodes.toArray();
      }
      // Return immediately if nodes is empty
      if (Array.isArray(nodes) && nodes.length === 0) {
        return;
      }
      if (nodes instanceof NodeList && nodes.length === 0) {
        return;
      }
      render(nodes, this.locale);
    };
    return TimeAgo;
  }();
  // Register the SupportPal locale
  register('supportpal', function (number, index, total_sec) {
    // Convert weeks to days.
    if ([8, 9].indexOf(index) !== -1 && total_sec !== undefined) {
      total_sec = parseInt(String(total_sec / 86400));
    }
    var translations = [[Lang.get('general.just_now'), Lang.get('general.shortly')], [Lang.choice('general.minutes_ago', 1, {
      'number': 1
    }), Lang.choice('general.in_minutes', 1, {
      'number': 1
    })], [Lang.choice('general.minutes_ago', 1, {
      'number': 1
    }), Lang.choice('general.in_minutes', 1, {
      'number': 1
    })], [Lang.choice('general.minutes_ago', 2, {
      'number': '%s'
    }), Lang.choice('general.in_minutes', 2, {
      'number': '%s'
    })], [Lang.choice('general.hours_ago', 1, {
      'number': 1
    }), Lang.choice('general.in_hours', 1, {
      'number': 1
    })], [Lang.choice('general.hours_ago', 2, {
      'number': '%s'
    }), Lang.choice('general.in_hours', 2, {
      'number': '%s'
    })], [Lang.choice('general.days_ago', 1, {
      'number': 1
    }), Lang.choice('general.in_days', 1, {
      'number': 1
    })], [Lang.choice('general.days_ago', 2, {
      'number': '%s'
    }), Lang.choice('general.in_days', 2, {
      'number': '%s'
    })], [Lang.choice('general.days_ago', 2, {
      'number': total_sec
    }), Lang.choice('general.in_days', 2, {
      'number': total_sec
    })], [Lang.choice('general.days_ago', 2, {
      'number': total_sec
    }), Lang.choice('general.in_days', 2, {
      'number': total_sec
    })], [Lang.choice('general.months_ago', 1, {
      'number': 1
    }), Lang.choice('general.in_months', 1, {
      'number': 1
    })], [Lang.choice('general.months_ago', 2, {
      'number': '%s'
    }), Lang.choice('general.in_months', 2, {
      'number': '%s'
    })], [Lang.choice('general.years_ago', 1, {
      'number': 1
    }), Lang.choice('general.in_years', 1, {
      'number': 1
    })], [Lang.choice('general.years_ago', 2, {
      'number': '%s'
    }), Lang.choice('general.in_years', 2, {
      'number': '%s'
    })]];
    return translations[index];
  });
  // Initialise global timeAgo variable (used in several other files).
  window.timeAgo = new TimeAgo();
  var index = window.timeAgo;
  return index;
})();