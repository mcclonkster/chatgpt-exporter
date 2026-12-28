<h1 align="center">ChatGPT Exporter</h1>

<div align="center">

## A GreasyFork script to export the chat history of [ChatGPT](https://chatgpt.com/)

[![license][license-image]][license-url]
[![release][release-image]][release-url]
[![GreasyFork][GreasyFork-image]][GreasyFork-url]

[license-image]: https://img.shields.io/github/license/pionxzh/chatgpt-exporter?color=red
[license-url]: https://github.com/pionxzh/chatgpt-exporter/blob/master/LICENSE
[release-image]: https://img.shields.io/github/v/release/pionxzh/chatgpt-exporter?color=blue
[release-url]: https://github.com/pionxzh/chatgpt-exporter/releases/latest
[GreasyFork-image]: https://img.shields.io/static/v1?label=%20&message=GreasyFork&style=flat-square&labelColor=7B0000&color=960000&logo=data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABmJLR0QA/wD/AP+gvaeTAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAB3RJTUUH3ggEBCQHM3fXsAAAAVdJREFUOMudkz2qwkAUhc/goBaGJBgUtBCZyj0ILkpwAW7Bws4yO3AHLiCtEFD8KVREkoiFxZzX5A2KGfN4F04zMN+ce+5c4LMUgDmANYBnrnV+plBSi+FwyHq9TgA2LQpvCiEiABwMBtzv95RSfoNEHy8DYBzHrNVqVEr9BWKcqNFoxF6vx3a7zc1mYyC73a4MogBg7vs+z+czO50OW60Wt9stK5UKp9Mpj8cjq9WqDTBHnjAdxzGQZrPJw+HA31oulzbAWgLoA0CWZVBKIY5jzGYzdLtdE9DlcrFNrY98zobqOA6TJKHW2jg4nU5sNBpFDp6mhVe5rsvVasUwDHm9Xqm15u12o+/7Hy0gD8KatOd5vN/v1FozTVN6nkchxFuI6hsAAIMg4OPxMJCXdtTbR7JJCMEgCJhlGUlyPB4XfumozInrupxMJpRSRtZlKoNYl+m/6/wDuWAjtPfsQuwAAAAASUVORK5CYII=
[GreasyFork-url]: https://greasyfork.org/scripts/456055-chatgpt-exporter

English &nbsp;&nbsp;|&nbsp;&nbsp; [Français](./README_FR.md) &nbsp;&nbsp;|&nbsp;&nbsp; [Indonesia](./README_ID.md) &nbsp;&nbsp;|&nbsp;&nbsp; [한국어](./README_KR.md) &nbsp;&nbsp;|&nbsp;&nbsp; [Türkçe](./README_TR.md) &nbsp;&nbsp;|&nbsp;&nbsp; [繁體中文](./README_ZH-TW.md) &nbsp;&nbsp;|&nbsp;&nbsp; [简体中文](./README_ZH-CN.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/readme/hero-en-dark.png">
  <img width="960" alt="The ChatGPT Exporter menu opened from its icon in the ChatGPT sidebar" src="./docs/readme/hero-en-light.png">
</picture>

## Install

### Prerequisites

<align>Install <b>`Tampermonkey`</b></align>

[<img src="https://user-images.githubusercontent.com/3750161/214147732-c75e96a4-48a4-4b64-b407-c2402e899a75.PNG" height="60" alt="Chrome" valign="middle">][link-chrome] &nbsp;&nbsp; [<img src="https://user-images.githubusercontent.com/3750161/214148610-acdef778-753e-470e-8765-6cc97bca85ed.png" height="60" alt="Firefox" valign="middle">][link-firefox] &nbsp;&nbsp; [<img src="https://user-images.githubusercontent.com/3750161/233201810-d1026855-0482-44c8-b1ec-c7247134473e.png" height="60" alt="Chrome" valign="middle">][link-edge]

[link-chrome]: https://chrome.google.com/webstore/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo 'Chrome Web Store'
[link-firefox]: https://addons.mozilla.org/firefox/addon/tampermonkey 'Firefox Add-ons'
[link-edge]: https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd 'Edge Add-ons'

### UserScript

| Greasyfork                                                                        | GitHub                                                                                       |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [![Install][Install-1-image]][install-1-url] | [![Install][Install-2-image]][install-2-url] |

[Install-1-image]: https://img.shields.io/badge/-Install-blue
[Install-1-url]: https://greasyfork.org/scripts/456055-chatgpt-exporter
[Install-2-image]: https://img.shields.io/badge/-Install-blue
[Install-2-url]: https://raw.githubusercontent.com/pionxzh/chatgpt-exporter/master/dist/chatgpt.user.js

> Make sure that the [`Allow User Scripts` is enabled](https://www.tampermonkey.net/faq.php?q=Q209) in your browser settings for Tampermonkey.

</div>

#

## 📚 Supported Formats

- Copy as text
- Screenshot (PNG)
- Markdown
- HTML
- HTML (Rendered) — saves supported interactive replies from conversation data. Card programs run in an isolated worker when you open the file. Unsupported replies show their text instead.
- HTML (Snapshot) — an offline snapshot of the open conversation, including supported Intelligent UI graphics and visible control values. Controls are frozen. Images or embedded content that cannot be copied may be missing.
- JSON (OpenAI official format, TavernAI/SillyTavern and Ooba)

Under an answer, click the clipboard icon beside ChatGPT’s Copy button. Choose **Copy reply** to copy text and formatting already on the page, including tables, links and supported control values. It does not fetch the chat, follow links or open widgets. Images and embedded media are represented by labels, not downloaded. Unloaded tabs, files and hidden content may be missing. The receiving app chooses rich or plain text.

In a saved chat, **Save as JSON…** in the same menu asks before fetching the entire conversation from ChatGPT, then downloads only the matching assistant message records, including available widget data. Cancel to avoid the request. The file can contain private metadata. The optional message timestamp setting can independently load the conversation, even if you never use these actions.

Use **Export All** to export many conversations at once. In **Select Project**, choose **Outside projects** to show only chats that aren't in a ChatGPT project, including chats with custom GPTs. This filter applies to chats loaded from ChatGPT, not to imported JSON files.

In **Export All → Select...**, choose **Updated Today**, **Updated Yesterday**, or **Updated This Week** to select conversations by their update date, regardless of previous exports. Today and yesterday use your local calendar days; this week means the rolling last seven days. These actions replace the selection within the currently loaded, search-filtered list; they do not export automatically.

The export progress bar separates fetching conversations from preparing JSON files, compressing the ZIP, finalizing it, and requesting the browser download. ZIP percentages come from the compression library. “Download requested” means the browser was asked to download the file, not that it has finished saving. During file preparation, **Stop after this batch** lets the current file finish but prevents another batch from starting.

Choose **JSON → Raw API response** to download the current conversation's API response body before JSON decoding or export formatting. This preserves the response body's whitespace, escapes and number spelling without adding an array wrapper. Existing JSON exports are unchanged.

The raw response contains private conversation data. It does not include HTTP headers or separately downloaded attachments. The browser handles HTTP decompression before this body is available; this is not a network-packet capture.

## 💬 Using DeepSeek too?

Check out [**DeepSeek Exporter**](https://github.com/pionxzh/deepseek-exporter), a sister project that brings the same one-click export to [DeepSeek](https://chat.deepseek.com/), including DeepThink reasoning and web-search sources.

## 🤝 Contribution

See [CONTRIBUTING.md](./CONTRIBUTING.md)

## ⭐ Star History

<div align="center">

<img src="https://star-history.dera.page/svg?repos=pionxzh/chatgpt-exporter&type=Date" width="600" height="400" alt="Star History Chart" valign="middle">

</div>
