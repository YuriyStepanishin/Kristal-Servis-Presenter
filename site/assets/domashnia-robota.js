window.domashniaRobota = [
  { source_page: 2, subgroups: ["Пельмені"], title: "Пельмені ручного ліплення" },
  { source_page: 3, subgroups: ["Пельмені"], title: "Пельмені" },
  { source_page: 4, subgroups: ["Хінкалі", "Вареники"], title: "Хінкалі та вареники" },
  { source_page: 5, subgroups: ["Вареники"], title: "Вареники" },
].map((sheet, index) => ({
  ...sheet,
  page: index + 1,
  group: "Напівфабрикати",
  tm: "Домашня робота",
  image: `images/catalogs/domashnia-robota/dr-${sheet.source_page}.jpg`,
}));
