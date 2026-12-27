// The songs to choose from. Phones load only the chosen one.
//
// To add a song, put its mp3 next to this file and describe it here:
//   id          short name, sent to the other phones and remembered
//   name        shown on the button
//   loopStart   seconds; the song jumps back to here when loopStart + length is over
//   length      seconds: a whole number of bars, or the whole song. The file must go on for about half a
//               second after that with what follows loopStart, so that a decoder's
//               padding at the start of the file does not matter
//   volume      set so that all songs are about equally loud
//   mark        a moment of the song, 1000 values (both channels added up, 4000 per
//               second, 128 is silence) from the second markAt on, in base64. Browsers
//               put a different amount of silence before a decoded mp3; finding this
//               moment shows how much
export const SONGS = [
  {
    id: 'apex-point', name: 'Apex Point', file: './apex-point.mp3',
    loopStart: 15.56642, length: 284 * 60 / 124, // 71 bars at 124 beats per minute
    volume: .50,
    markAt: 15.5,
    mark: 'gH2Dg39+f4GFfnuCg3+Af4CBgX6AgX6Cgn5/goF/foGBgH9/gYKAf4CAgoF9f4N/gH99gYJ/gIB/goGAf32Cg36Af36DgICAfoGCfoCAgIF/gICAgX6Ag4B+gIB/goB/goGAfoGBgICBfoGBfoCBgH9+hIB9gYB/gYCAgX+AgX6AgoF/gH+BgH+CgICAf4CAgIJ/f4KAf3+BgYCAgH+Bf3+BgYCAgIB/gIGAf4CBgH+AgYB/gYF+gYCAgIB/f3+BgIGAgICAf4CBf3+BgX+AgICAgX9/gIGAgIB/gICBgH+AgYCAf3+AgH+BgICAgH9/foGAgIGBgYGCgIB/gIB/f4B/gIB/f4B/gIGAgYF/gICBgYGAf35/gHx/hIN/gYWFe3uTh2uAj5BbpW6CbGp5m7+pbktEUHKftreunox/alFESVpwiqCxu7aom4t2Xk0/OkhcbHuOorjFzc3Nv7CQemZRQzUqGxskNElkgZu2ydvf6Ovq5NfMuqOMdl5KNi0gFRYYFR4mM0FWa3iLm7HB0+Hp8Pb49PHn39DCrZ2HcV1MOSkeEg0GBwYNFh8pNkNRYXOAkqe0vsrY4+33+vn/+vXu5NzOwKyhkYBzZ1lRRj0yJyQcFRYXFhcbIigzN0FPXWt9h5SgsLrDztTc4Ons8PDz8e3o5N/UzMK1q6KShXptZVpPSD85Mi8rKyQkIyAiIyQkJywyPEJKU2Jpd4WPm6OyvMLL09re5uvp7+ny6+7p6+Ti29nTycW4saWhkot6dmViVVBAPTIuJyUgHRgZGBkWGh0eISUpLjQ3QkdRW2dxeYOQnqmyvMnP2uLp7vL19fv5+/r48/Lw7urj3dnSzcS9tKqjmpCDfG1nXFRLQTgvLyolICAcHBwdHRobHyQkKS4zOD5ETVJYYWlxeH+Kk5ujrbfAxczV2+Po7O/y9fn4+Pfz8+/r6ODZ083GvbGpo5qPh352bmZdVE1HQjkyLCgnJCAcHRobHR8hIyQoLTE0OUBETlVbZGtze4KJkpegp622u7/IzNHX2eDi5ers7uzv7O7s6ebj4NnU0MW+tqyjmI6Cem9oXlRMRUA4MS0pIyAdHRkaGRwdHCEkJSkrMjU6QURNVFxmcXWDiJCZoKSsr7q6w8XKzdHX2tvi3+fm5ujq5+Xm4+Dd2tXSycW6tq6mm5OLgXluZ2FXUkhEOzYyKygmIx8hHx8jJCQpKS8uMTY2PUFETFRdYWt1fIOMkZmfpKmsr7a5vL/CyMvN0tPY3N7e393i4OLd29nW08zGv7qyq6SckoqCfHNtZV5ZVExIQUA8NjQxMTIxMjI0NTU4OTk8PEBDRw=='
  },
  {
    id: 'afternoon-gambit', name: 'Afternoon Gambit', file: './afternoon-gambit.mp3',
    loopStart: .3, length: 176.1, // the whole song, with its own ending
    volume: .53,
    markAt: 4,
    mark: 'gIB/fn18fHx7e3t8fHx8fHx8fH18fX5+f4CAgYCBgIGBgYKCgoKCgYGAgIB/f35+f35+fn9/f4CAgoKCgoKCgoODhISEhISDg4ODg4KBgIB/fn59fX1+f3+AgICBgYGCgoKBgYKCgoKCgoGAgICAf39+fX18fX19fn59fn5+fn5+f4CAgYGBgIGAgYGBgYGBgYGAgICAgH9/f4CAf4CAgICAgYGBgYGCgoKCgYGCgoGBgoGBgIB/f35+fn5+fn5+fn5/f4CAgICAgYGCgoKCgoKCgoKCgoGAgIB/f35+fX5+fn9/f3+AgICAgIGBgYKCgoKCgoKCgoKBgYGAgICAgIB/f35+fn59fX19fX5+f39/f4CAgICBgYGBgYGBgYGBgIB/f35+fn5+fn5+fX19fn5+f3+AgIGBgoODg4ODg4KCgoKBgYCAgIB/f39/f39/f39/f4CAgIGBgYGCgoKDgoKCgoKCgYGBgYCAf39/fn5+fn19fX19fX19fX19fn5/f4CAgYGBgYGCgoKCgoKBgYGBgIB/f39+fn9/f35/f4CAgYKCgoODhISEhISEhIODg4KBgYGAgH9/fn5+fn5+fn5+fn9/f39/f4CAgIGBgYGBgYCAgH9/f39+fn19fHx8fHx7fHx8fX19fn5/f4CAgYGBgoKCgoODg4OCgoOCgoGBgICAgIGBgYGAgYB/f35/f4CBgoODg4OEg4SDg4KCgoGBgYCAf39+fn5+fX1+fn19fn+AgICCgYGCgIGAf4GAf39/gH5+gHx5g4J6jH9/mIl4SZNqmEZ5mImmwbmsjWxGTj4ZSk2PmfH/08esmTlLUlcSNytKuXfbuaDng5e8gIdRH2dpcINaa7troIKOv3yoZZuHeH9sm2NSa0ade5RgkmlwjHuSpqiVfIiSpa6Nbj1cXIR+dW98gnNxlFmAimyNo7yxnoZueFZJTGB8fXeanLezf3J6c3l/iYSLgohwaX1cWmF5hn2PoKSKhn50iYqgfoV9fnl4eW5wXH+JjZ2Ym5KOl3+LZ3FlY3ZueXaPiYN1dYyZmpOToZOOfW1oeGRlZnKFjIqOg4l+f46Ik4GEgX2AdHhvanZqe36JjYV9gI2Mj4mCfnyFfn51cHFtdnt3eYWIhoqHkpORh3l4fHdybnp6d3eGhoSDiIyMi4aMh3+DfXh0dnNvcnJ6f4eSjYuLh4WAhIOCgoOCf4B/g3Z6eIB6e316gYeLiY+OhYB5eYN8c3N4dHt/hICHiomFhIeIf3t7eHd4dXZyfX+DhISHgoSDg4KHgoJ9e314d3l6foCCg4aDiIWFgomEhIODgYB7enZ2eYB/fw=='
  },
  {
    id: 'deep-house', name: 'Deep House', file: './deep-house.mp3',
    loopStart: .5, length: 128 * 60 / 122, // 32 bars at 122 beats per minute
    volume: .64,
    markAt: 22.5,
    mark: 'jnptaGx0cmp4f4WEiI10d399hHN4e3yGjImBdYF5foN/ioaNloaAeYKGg4B7g4yIkI6CdXl9hYSJiI+NjYyCbXhxenl7hYuRmImGa3d3dn1tdHx4gIiNeniAenp7en+DgYd2bHB4fYF/e4SMio2Lcm94c358goGHhIqRiXeBfXp0e4SLkZiTeXSIj5KVj314bmJudHJrd3uBfoydqqq/oJaTf1AoQF6JkXN0dIaWkqGip5J/bFJdcGpxe5qZjoWMcEQzS3C58/PDqINVIAEWRXCar8C+vqeMj355gnt2W0s1Lk2Aw8+9vq+tmHtvanNiSzkyXXuUqcPV1LehjGMpGSZSd6OtraqbmXBNZXOPkZqNjZN7V09La32RqaOUeGNlgKGUipKVhmZOWG52hX57do6hopejqLCJfFw7JiQ8cqTP1dLGsKNlOUZeb1dgcYOWl46IjpunqK2Qd19FOVBgbnibsLKtjIOMiIZoV1lvhndhfpaokJyUc2BWYnaTn6WlnohwUDtQfIeBipuhpqKJZ3iAjX96bW9qX1d3jIySr7y0mYRzb29TPkRYg52gj6G9tqWYfWNRTUdMaIWVoqqmn4ZgcYyVb3GAhYZ4WVFikJyen5mZi3RlZHZmdo2XioaGeYGKd2BZepamlHyLnpiAbWlYYm5lcYaln6exn411Y2Nuc1NgeZCZk4JxgKijm4iMiHVcREphaYKbp6qlpJKMiG5SSWh4gYuUrMrp5/Tj0sujjXVXUT04HBsNIxkuPmJgfJG5wMPM09/c09K/tqmWeWhMREkxNjA9MDw+Q1RYYHqOrrfFzNPd39LKvqujl4Ryb2dkVFM+Qzs5PzxCQU9ba3iAiZWqucHGyMrIx7ion5mWkIOCenVrZldOQjs5REhOUldgaHB4d4SNmZ2coau4vLa0s7OtqaWWkYp/fH91bWFhYGJaW1dUVVNMR0xZZXF3fIyTmZyXlZCSkZmip6qqrbGupJ2Zl5OHfHx4eHNtZWJqaWtrYmBeXVxbYmBfY2tzdX6Ch4yOhH2Hj5SVmZ2kqKejoJOPjpCRlJeWk5KOiYJ/end0bmdoa25wb2NlcHJubnFrZGJjZGltcXZ/hYOMj4+KiX18f4SGjJGTm6Oko5qTjImGhouUk46OjoeFh4eHh4F4fHx4dnRvbnR4eHh6dm1tb2pnb3Bvc3Z3fn58enRna3B4eYCAhoqNjoyGiHx3e36BjZKQlJaKjJKRjo+Ih4iHhoR/g4aMk5WUkZB+eHlzdXp5en1/gIiJiYZ6a21ubW1zdnx9foF6ent0bXN3d36CeX17d3t/gYSEfX+EhIOAfn6EgoqOkQ=='
  },
  {
    id: 'tech-house', name: 'Tech House', file: './tech-house.mp3',
    loopStart: .3, length: 185.19, // the whole song, with its own ending
    volume: .35,
    markAt: 6.25,
    mark: 'n5+hoqKgnpuYlpSUlJORj4yIhIF+fXx7eXdzb2xpaGhoaGdlY2JhYWFiY2NkZWZnZ2hpa21vcnV3eHl7fH+ChYiKjI2Oj5GTlZaYmJmZmpqampmZmZqZmZeVk5GQj4+OjYqHhIKAf358e3l3dXNwb25ubW1sbGtpaGhoaWprbGxsbG1tb3FzdXd4eXl7fH6Bg4WHiImJioyNj5GSk5OTk5OTk5OUlZWVk5KPjo2MjY6Ni4iEgYCBgYKBf3t3dHN0dXZ2dHFvbW1ub3BxcW9ubm5vcXJ0dXV1dXZ4ent9fn+AgYKEhYaHiImKjI2Ojo2NjY6PkJGRkI+NjIyNjo6Ni4mHhYWFhYWEgn9+fXx8e3p5eHd2dXR0dHRzc3NzcnJzc3Nzc3R1dnd4eHl5enp8fn+BgYGBgoOEhoeJiYmJiIiJi4yNjo2MioqKi4yMjIqJh4aFhYaHhoSCgH9+fn9/fn17eXh4eHh5eHd2dXV1dnZ3dnZ2dnZ3d3h5enp7e3t7fH5/gYGBgYGCg4SFhoaGhoaHh4iJiYmIiIeHiIiIiIeHhoWEhISEg4KBgYB/f39/fn18fHx8fHx8e3t7e3t7e3t7fHx8fH19fX5+fX5/f4CAgH9/gICBgoKCgYGBgYKCg4OCgoGAgIGBgoKCgYCAf3+AgIGBgICAf39/f4CBgYB/fn5+f4CAgYB/fn5+fn+AgIB/fn19fn9/f39/fn5+fn5/f4ChtLighFdISlx+obG1p31gUUJZdZqst6aRblJJUGWDpbGyooRqUkpVboWjtK2fhWlWTFZqhKKxr6SKbVdQVGaDmquuppN3YVRVYHWMoK2onohwXFRXZn6Wqa2olnxlV1RbcoicqqqfjXdjWFdjdoudp6ici3RiWFhleY+fqKWYhnFiWl1qe42cpaKYh3NjWl1oe5CfpaOWgnBjXGFsfY+boZ6Ug3NmYGNtfYyZnp2ShHVpY2RseomVnJ2ViXpsY2JpdoaVnp6XiXhqYmJqeYmWnpyUhndrZGVteYiUmpmSh3lvaGdtd4SRmZuUiXtuZ2Zsd4WSmZqTiHpvaWhtd4OOlpiUi35za2hsdYGMlJeUjIF0bGhrc3+LlJiVjYF1bGhrdH+Lk5eUjIF3b2ttc32HkJSUj4Z7cmxrcHqGkJaWkIV6cWtsc32HkJSTjoV7c25vc3uEjJGRjoZ9dW9ucnmCi5CSj4h+dW9tcHeAiY+Sjod+dG5scHeAiY+QjYV8dG5tcHZ+h4yOi4V9dG9tcHZ9hImLiYN6cm1tcHV8g4fT9fPrvE8OCAENHmzJ8PX38ujYpFsoFxMTEBMUHThuq9Xn8PT2+A=='
  },
  {
    id: 'the-polished-pivot', name: 'The Polished Pivot', file: './the-polished-pivot.mp3',
    loopStart: .3, length: 176.28, // the whole song, with its own ending
    volume: .54,
    markAt: 37.25,
    mark: 'Z2NgWVRTU1dha3N6fH5/goaJiY2UmJ2dlYuBfHh1dHNwb21qam91fIKJkZqirLKyrqiin52Xj4iEhIWFgntzcHB1e3x5c25tcXR5enRtY1pXWFhcYmpyeoCDgoKGjJKanJycm5ualpGGenJsaWtvcXJzdHZ7hZSfq7O2t7e1saujmpSPjIeAenZ1eXx7eXJtbG1zeHh4dW9raWNdVlBOUFZgZ251eX2DhoeIiYySmaOknpaLgnx2cWxpZmVjZWhscnqDj5yps7i8u7q2sauim5SQjYyHgHhyb251e4B8d3Bra2tvdnZxaV1TS0hMWWp6hIuJf3p1fYuirbCsoJOJfnZ4en13d3h2bmNfXmhweoWcqa62t7ClnJeaoKOdnpiPh35ya29vdXJtZ2t7dWVbYWt6cF5cbH+EgF5SY3ebmopwYFZrfYiEcZes39KKVThEc7SOT09lcZGQSUB1prO9o25xlamvyMCJjrKsjmZFQoG+yLCWjV1gZ00+UH1wkJ1tTFdhXq2gUjCLeoeNXDRss5i4q2YocYJ+jJdyeMvFqWU8G2aiqJKPiYGYkn1NVmaIobONVFFthJqxclN4oZGSg0dTqcKutYQxQXdmZpB0WKHDmnxkIjKIp5eimnWWtqBnaWNpkK6RZmVhc5e5jXJ9i4mfpYGDsMm4tH40IUpRWn56X4O1l4B2WVWs1bu8v5SVxa6HiYJnjK2HY2JTXZOcbkxANkptbVRVanp/ckEOASJKY4CGfYissZyKa0t0taqahWBMdINVQUhAZZuWd3mGirbv2bGjoa7Mzrq0zeLg0JdRMUxtgpeqjomUiVguKTNjloZwYkk6Y39tZ4ODf5B+WU9wmcPImWFsT0BMZVZqka+KbzIkMmF8lJunpsPEusHU1N/fz5RhWW2MmpGKe3hvVTwpSISrpp6MclxianRnZHqkn4d4dHGNl3tUTVh1go2ZqaWUh2MvGSlcg4uNf293iXRfcKTc/OTDtqKYtbGDV1ReY1ZSY3ibx69tKRkvWXGRsK6hqYRFGSdZmbSwl3FddnhuXWCGoYlvcHByoLqnakE4P0hXfpam1Nmud22IstHX386vqK2QX05agoxxX15fdKKbck9LW2toa3VzjbmnZTdEYYSEgHlubY+YdVFRa4qKg3Ftcp+si1M2QFtyhI6VlMDIr4F4kbjO0cuwkqGtnXNeXW1oYV5hXoWoonZKPEVYan6KjKOkjVw/RmB9hpCJcnONm4JtbIKBa1ZcaYezvaBoRztETGOLp8Th3aRuaIO0ydfTu5+cnn5YSVprZlNERk2Ht7d9SDY+TF10g4uzxLV7SDtZepmikQ=='
  },
  {
    id: 'tuesday-night-gambit', name: 'Tuesday Night Gambit', file: './tuesday-night-gambit.mp3',
    loopStart: .3, length: 176.78, // the whole song, with its own ending
    volume: .49,
    markAt: 15.75,
    mark: 'eXl1dnp6en+Ae3uBgoGDhX97fX+Aho+OiYV/eHmBhIGBf3l3fH99gIaHh4uMhIGEhIGEhX54enp5f4iIg4F7c3J6f31+fnl2e316e35+foOGgX6DhYWIi4aBgH98foSEf356c3J7goSIi4eEiImDgYKAf4KEf3p9gICEh4J8e3p2eX+AfX17dHJ4fn+ChoJ/goN/fYGBgYeLh4GCgoGDhoF6eHZ0d4GFhoiJg4CEiIiJioWAgIB7eHt7e4CFgn18fHp9gn94dnVxdX2CgoSFf3t9gIGFioiFh4iEgYKAfYCEgHl4d3d8g4WCgoKBg4uOjIyKgnt7e3p8gYKAgoN/fHx6eHt/fnl3dnV6gYOAfn16e4GFhYaIhYGCg4KEiIaDgoF7dnZ2dXuDhYOFhYWJkZKNiIN7eHt+fX+CgHx9fXt8gIF/f355dHRzc3iAgoCAf32Ah4qHhYJ9fIKHiImLh4B9enV0eXx9gISCf4CBgoiPkY2Ig318gYOAfnt2dXqAgYKEgXx6eXVzd3l6foKAfX18e36Eh4SDgH1/iI6NioV9d3h7e3x/f31+f3x7gYaJjpORiYR/enp/gX9+fHh4gIeHhIF6c3R3eHh8fXt9f3t4e3+BhYqIgn9+fH6GioiGg3x4fIGAf355dHZ7fYCHiouNj4mBgIB/gYaFf3x7eXqBhYOBgHp1eX9+fn96dHV6enuBg4OFiYR8e35/hI2OiISAenh9gH18fHh0eYGFiIyKhYWJhoSFhYKDhoJ5d3l6foeIg399eHZ7fnt5e3h0eH+Bg4eFgH+Bf32AhIOGjYuDfn16eoGDfXp6d3Z8g4OEiIeDhYqLiYyIgX5/fXl8f36Bh4Z+enl3eH+Cfnp5dnN4fn5+gYF8fYGDg4eKhYSHhYCBg4CAg4N7dXRzdoCHh4WGhYOHjIuHh4R9ent7e4CEgYCCgHt7fHt7gIJ8d3RydH2EhYOCf3t+g4OChIWCgoaHhoiIgn18eHR0eHl7goaEgYB/gIiQkI2KhX59f357fX17fICBgIKEgHx6d3FxdXd8g4iFgHt1cnmBhoeKiYaHi4qFg396eHt7e32CgX+Afnl4fYCGkZiYkop9cnF1eHuAg4SIjo6GfnZsaGtvdX6IjIuJgXRramx0gpGWl5OJf3t9fHt8foCEjI6JhHpxa21udICPmZ6kmIRxaGNoeYuWmZmQf3Z0bmptdHiDkZaOhXdmXGBnZ3SDj5WXm459eXmCjJydqJedc3FiV0s/cXtMkrnYQoLEkHpH4oe8hNTLqVk4liABQGxuSoGvhzmNumlun9mrobO8oU5GYiFdY2Z+wceaoaqdTg=='
  },
  {
    id: 'breakneck-swing', name: 'Breakneck Swing', file: './breakneck-swing.mp3',
    loopStart: .3, length: 175.17, // the whole song, with its own ending
    volume: .51,
    markAt: 10.75,
    mark: 'eIuwUWl9UZtokbOTZlGXWXyTb42Qq4phfm55cWOZxmlPqIlufGOfgqdmd4Jei4eaWImfcnOFYX+JtJKBpmBuW3uEd6SAhI2RYltlcHjFm25rpGiQeG+Im4KUWWZ5i2WVqG+acG+AbW5qn6GkjH5qcGthlaF2g6ODgkBflX+Fm3+EdWx/hZB+nXqRZY1uaJiLrI1oTYiYZG16ho2Bk4N4d3J/ioR/jaJ6jm5zhWOkgotxjHByd5h+al+RjntWd5CNj5Bqn3KAgHmEiX57j52JZHB0eX+QdXycjG5qenSEqoCCdnd+joFzgYKElYR1aImIk4NmeoSEfm14dIiEf5CCg2dph5V8c4eOlYN4dXd6jZCXZm98jn2Bi3+Djnx4en+JeYqOh4d3bYCHg3h4e4mJfYCCeXGMe4aOfHhziHB9hHGRg3p/h4iDhIWKfnqRfYGEfoF7iIFneX+Pc3B/fn+Gg4F2f4mDenmIiIWFgYZ+c4KIi3Z8gIiFfnx2fIiDhWl6hn2Eh4xygnp7kodyfoqGdY9weYR+h3V2hIWJbHx/eYN/jnx8ioSLdoCChn1vj5N5jYmFbXiCf3eCgYKAfIRsgYx3oXpkn1KXj0OejmDDYn6ZSYmQV6ppZrRie35TzpFhqWyRlk+XjGqNa3KNP3CQUaB5as9qn5l4uJSFuHpsiD+GfVaKh0SYPWxzR3F6bq9ehqKFqaOCxaeVs3mHmF6TdmyQQ3pyN2JrZot2a61+moF3mYh9sV5yakmSZWZ+hqKhaY+Jep5/e8Jmoo+CpYJ5n4ijm16Dc1RjTV6FNWZZS25ScY5po5KLwomRwY6PtIOpc1aPiIOKdJqMa4dtfX1ngpJtkG97mW9zknigg2ODYXNwUmyWbopnZmthi5t4ooanwYyEtIycnH+lglhnZ3RxUJmWdHxgfZ1ceJSIjnJvn217knafkH6VY2SFbHlta49yfG5PfYZ+nXV+qYCmm4yYg5Gsj4dzaY59W4SAjo5beY5qhH6OlWSOgWJxanSRamyUc3l5bJl4aIpyhWCHcIdeiJaFl6ebkJjBjXaO/7J7XVlZXnJigH5xV3J4WVZYhq51dY6bepWXu4tZjmCUbFRZnXOgfG13DmpzfoiZorGaxKbOp3K7x8SheWFAKlhQdnGGjZyWvJBrf3N5RF0za0lrV4CclLfG0K+vZFMeRVxAdG1tsZ7BrpmZpayqy4afWZNtST4JTmqSlLmpgFd4kH5pfmuYhIBzcFmFkJXHibByjGRadmuNpNKzsFVBLh9pYZOYj7e5v6F2MGFmPnJimoKzjphgam+MxMPm3KhzW3NjKDtteIqanbhpeQ=='
  },
  {
    id: 'sharp-angles', name: 'Sharp Angles', file: './sharp-angles.mp3',
    loopStart: .3, length: 178.3, // the whole song, with its own ending
    volume: .49,
    markAt: 34.25,
    mark: 'bVlYWV9XWlNmcoCCeGlmZmRrbHF8na20lXxYV2V9iIZ+e4WCiIBzaWt1gYmIhYmVkpaEgn2Xo7Wpno6Zo7Wzn31sbXJ3bmVdY251eW5oYGVhbmNqa4iVrZuLaGJjdYOMhX6GipSHa1lTXXB/h4mLnJuTdmlnh5Gkm6OTjoiVqbOhg36Cnp2Fb2h+h4VmWVRscmtZUGKAjZKIgXNtX2h7lJiIfXuWmYhjU191hHNtbIuXmHtlZn2QlpSUlZWMipCeoJSIgZekpYx8eo2Zi3Nbam98ZFNJX3SFgnVwZWJcZ3qKjoyKlaOghWdccIWOg3WCkJ6Kb1hkdIqRjJKNk4OGhpOMiX+GmaGchHiClpyKcGhzgoJqVV1vhYt7bmFjWVxdeYORhIWMkpB7bGqGlp2PiZOjpYZjVGZ9kYqBfoqPjHp7eomDhYeZm5qId36GhmtXU2RzbFg9WHGYjYB0gYSUn62yyNzV0MzJv6iPlJeek3tjZGJRMggBFTxBOiMsLUE2Li84T1BYXm18gHmImai2rqq8zuHYwLvL8PXmxLevwLm1qqqvp5+IfWtpUFZZbnRzb3SBin9uZHeVsbSnmpemn5N9dHd7eW5qYGxcXlFXVVVMSlRaXEM3Oll6gm9aWWV7hY2VrrzFubGgpJeYjpuZo5iTj5OKcV9XdZGmm4iAgpGQi36QobzAxcXT0NXIy8TJvrqytbKbf2BhanNdPBwVIiUoGCcyT01KOj9CTldke5SjqamtrJuCanGNr7OkgnJvaV9FRUtqbXNiaGZpaWZwfJGZrbnP0sizrb7c5t7Ds7W9va+elp2Wi2lbT1FRSUZIWFpqZXNtZlJRa5i5v6+Yl5+il4F9jJygkYF4cmtdTUNISFlWZl9eR0VOdZGclIGKnbrDvrnE0tPFq5+bpKOdlJONjX53Z15EOTZYd4qBY1VSYmNiWmuJpK6jnZiinZWFhoiWmZiRinVfTFZrgH1pVVFlbXBdYG+Lk4p/fZOisaqurbq7uK6jlH1uc4+rsph0W1lcW0ZBSWVzcWFWXWNnWVhadYmboKGejoJ5i5usnIt8hpWbiXh0hJGPfG91h5SOiYKPmJ+Zk46Gg4Kcs87CrYuDg4yAcXCBmp2Lb2BiaGJUSE5ld3p0aV1USFNhfYB/a292j5CCeHyQl452b3mPkoZ1b4GQlIh/dHZyf4+psaqOgnyPk46Jk6u8u6KUi5mWiXVtfpalnI95dGVjY296fXFpY3B8dmlhanmBcWdheYaNfnFzg5GIe2RmX2hqeoOGe2tjZXRycnCEmaufjX2GkJeNhIehuL+3oJaHhn+IjZeUjYWBjYSAbA=='
  },
  {
    id: 'the-winners-lobby', name: 'The Winner\'s Lobby', file: './the-winners-lobby.mp3',
    loopStart: .3, length: 175.2, // the whole song, with its own ending
    volume: .48,
    markAt: 8.25,
    mark: 'f4F+f4F/g4J+gIF+f4KAgIB+gICAg4N/f4F9gIN/gIJ+f4KBgYF+gH9+gYOAgIF+fYGCf4GBf4CAgIB/gIGAgIGAf4CAgH+BgYCAf39/gYN/foJ/foKCfn9/gIGAgoJ+foCAf4KBgIJ/fYGBgIF/f4F/f4OAfoGBfoCCgICAf4CAgIGAf4B/f4KBf4CBfoGAf4B/gIGBgYKAfX6Bf4CDgoB/fn+BgYGCf35/gYCBgH+CgH6CgX6Af3+Bf4CEgH6AgH+AgYCAf3+CgX6AgH6BgoCCf3yBgH+CgoF/fn+AgYCBgX5+gX9/goF/fn+BgoF/f399f4KCgoB/gX9+goJ/f4CAgX6AgoB/gIF/gH+AgoB/goKAgH5+gYGAg4B9f4GBf3+AgH9/goKAgIB/f4CAgoF/f39/gYGBgH5/gICAgYF/gIGBf4B/f3+AgYKAgIB/f4CBgYB/f4F/gIJ/foGAgIGAgIF/foGBgICAf3+AfoOBfYKAhIGCbYtiaOO3AWqaiJl4n21vdpFngqqLcXBvh3h5n45rfYt/bYmMg3N/YZyTfmGVqkSQeYF6mIpzaYl/fIGKi3RpnIlvgI11fIV3h4pujH6GgYpXWqPGVHxyqIOFj2FTmpWCcVeUmTaliJZokJVwiGt7nIl0jaV3XnaRXJ9lhHGQeYaUV5CVVKBwdpaFiH+PcHeKf45ycZd/eYuDgH+AfX16fIKAcI6Ifm+HfZCLY4KNi3OAdYGCb5uVYIKacYl6h3V5i352iYl3eIJ5iIF5fXeJfH2Nd36HdH2PeYt1cph6hYh8cIp7iXiMhH1zhIWAhX6Cd4iFgn9/gHmFdoOAiH2AgYN8gYF7fH+Fe4KEfX1+hYN6gX58hXmEgIB/goJ6g4V7f3x+hYF7g4GCf35+hn98gH99hYV/f32Bg4F+foKCf35+gYGBhX5+foCAg3yAiH18fn59h4N+f36AfX9+hnx+foV+hX6CfH5+g4CAgHyDf4GAhH5/hXp7hYCAf4KBgoF8hnuFeIJ+h32Ff395h4GAfn6Cgn6Agn+Cf4F9gn+Cf36Dfn6Dgn+Afn+BgYKAgIB+gX+Af4J+gYGBg399gYB+f4CAgX+DgX2AgH6AgYCAg4B9gIJ/gYF8foKCf3+CgIGBgX1+goN+gIB+foOCgYGAfX6CgIJ/gIGAf4GBgH+AfoGBgICAf4N+f4GCfoKAfoCBgIB/gYJ/gYF/foCCfoCCgH+Af4GCgH9/foCCgIGAf4GAfoCAgIF/f4GAf4GBgICAf3+BgX6Af4KBgH9/gH+AgYCAgH+BgYCAf3+AgIGAf4CBf3+AgIGCgH+Afn+CgICAfw=='
  }
];

export const LOBBY_SONG = SONGS[0];

// These play one after the other in matches, unless one song was chosen.
export const PLAYLIST = SONGS.filter(song => song !== LOBBY_SONG);

// Seconds from the beginning of a song to where it starts over.
export const endOf = song => song.loopStart + song.length;

export const songById = id => SONGS.find(song => song.id === id) || SONGS[0];
