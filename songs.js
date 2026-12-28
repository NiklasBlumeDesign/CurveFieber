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
    id: 'piano-house', name: 'Piano House', file: './piano-house.mp3',
    loopStart: .3, length: 182.25, // the whole song, with its own ending
    volume: .39,
    markAt: 14.25,
    mark: 'jredY3idh6WdkZpeSGlkd8GyqKGGgHJefl4+i7ijlXBvoomHg1s/VleWuJ6ZfnF+XDmLn3ZqcomTaXOSdH6ZjIxjO2qQoqp8WIqOiZ2VknJKZoZmibKqsJV+fm9dcFprsK+bhnWLm4OVgT5DaYO0qpmTf3d5TFaTfXl8jJGBXYuOaoOPiHBKTpGbn5VhYImBkZuMdVhWi4BclauvoIV2glVYdmyQrqKRhXiXj4SUXjZjiaO0oZSSdnxxS2mHgo2Vj4xwaph/bYaMdmJSdqSSmntecoZ5ko1ycWJ0jGhnnqajkXt2Z0ZueH6fppSSf3aVfoF0U1GGlqqrlZWFdnpeTnyMjJ6gjoNkgJB1dYyEc2VlmpyOi3RnfXx+k35ybXCNf1p5ppqVhXdxUlN+g4iblo6JdoKGd3xjU26VlaeZlI99dW1VWoiMoKidhXFtjIFvgYt/dm2EoIyGhHhxhHyNhXp4eXx5cGyRn5GBgXtvb3ZybYCei4J5dHaIlJCEb2xmdW14kJuhnI91a2ZfaYqbhI2Sfn6Nl4l2ZmRffJaXopmJe3Zobnl8iZKZgnN0cXONnYmFf2lifZCEgnx8eHyLkJWDcW51YmeFh5yjnol6aVlUdpqIiZSJgYWMj35nYWh2ho6gm4qEfm1mdm58l6OKfHtwbHqWkoOBd218h4WGeHaBfoiPkod1c39tYnx9jKKoloFyXVZnjo2CjpGKhoeLhWpbbHx/g5SblImJeWNtZ2eQppOGgHR1cIiVf3x5dYOCeYuEdIKEf4aJhX17iHpgcnt7lqmejHhfXmh5iIaIkI+NjH6CeFxqgnh8i5KalI6HbGRhXH2jm4+Ment1dYmGeHN7iIl4gol7fYmAfoN6eoeOhm5odniEoqWUgmZjbm96h4eMk5GRgn17ZWeEenKFjZeamJF3YV5ecJWdlZGEfnx1eol8bXqKi3x9i4Z7hoN0fnh2i5SIeWhveHeSo5qJbWR1bWiCioOMj5CHenRrZ3l7bXqDi5ObkYFmU1ppfpCYkYR6fXZsenxocoiIf3h7g3eW1NXt1KOGTzsvQj1VmrG8tLOkrnFmOkNHSFRUVGBgW4qbrKqusbPFx93Qv8h+Unk+Wl41RSMlLA4OJiU9cJHMvsjy8Pnt7+jXyM7MwJWSXUZJNzdWLVdMNDNJSCVaLidgJkJIOG+akbnBz9Xp9/Li5ta7ycTLubfEiapydnI3XF8WnDpAWiNOSCgpLC4KDDY/IzZXS5Bmh8y7rPSqm/aozrPF3bbM0eCxvu/e2f+T9r2zs6KJP0cxFzM6JTRGK0RPI0wjR2odWTE+RRlRKz9DSSZ0c5ixrg=='
  },
  {
    id: 'acid-house', name: 'Acid House', file: './acid-house.mp3',
    loopStart: .3, length: 171.3, // the whole song, with its own ending
    volume: .45,
    markAt: 26,
    mark: 'h4aKcoVrb2ZmaVh1UGBaU1xNU0ZUTzlENUwpJDGClH+Fa4t+aIBtgHp0gH+Odo+MkJWPlpiYlaGXmpt/l46BdXa01N2+tsOxtqScp52hlpOQkYOJi3uGfHd0cG1kd1ZRT01PLjVDmIuDdGh+Z2hfYWVlYF5kYGNpam5wc3duend/dntycoB4ZGJnsc7JsK2yraasnaSjpKKXnpybo5yYnpaZiZSMjIp6d3VsXE5Me6StmoR/h3t3cGJtZmRhY1peaWFkZWhhYG9kbF1hYF5iTkVFWKSyqpiVkpubkZGIj5SVkZCRjZ+XnZ2SlJyfk5CIiIyHfWJlYJ3CvrGXlJSYkYN6enxtfnJrdWp4cm1pZWpscV5bV1peVEc6PleVpJGMeHmCgodyenJ9fX+JeouEjY2CjoWdh5GHg4qHjnlyY2mhvce+rJ6gm6Wclo2Lho6Lf4uIgIh9fn19hnlya2tmaWhXSD5EcZ6dlYpzdHZ8eW9xZHNocXBxeHF7cnF7f4d8hXN8dniGdXNgWmWYwrW7opialqWbnY+RioiUjpiMj42KjY+Ri5WJgn1senp8cFtVSlmDoqCdjXd6eXh9d3BpamdpbmxtcXByb3RzgH1+f3B3b3d7enJiWlJrlbW2rqCSjo2UmJWRh4eJiY6SjI+LjY6NjI+VkYuJf4Z/hIR1b1hUUHWiqqmTjH50fn6DeHpubG5tdXZ1dmxucnZ9f353dm9wd3mAeG1dV1hciamyrJ6RioWPkY2QhoWEgIaHiYaMg4SKiZCPjouFgHqAgYd3a2NVVmORp62klYp8f32HgoB5cXh1eHp8e3p7fYGFg4GDfXt4enuAf3RrXFFZa5aqq6KdiH9+goOEiH6BfHV6eISBgIB/hoWLgoR/fXuAgICAbmheU110m6mqn5OKfYCAgod/g3uAdoN7en+BgoOHhoaDfYF8gH+FgnptY15VXX+Xq6WjkI5+e399jIOCf3d8dn53gYGDiYKLgoB+fn16iICDdWlhV1tjh5+qqJiZhHx8fIWDhIR/e3l5d3x9goSIhoiEfoB+g4GEgoF4Z2BZXGeJoKinm5GCf3t/f4Z/gX16en15foOEh4mHhX99fHp9hIKFfm5kXFpdb4yhp5+ajX95eHd8gISAfnt4dHh8f4eEhoSFgXx8e4F/gnt5ZlpVTNmo7PKigR1LCEtIlfux/NLUsm1BCEsBMycWY2LDxePQ2vHB+La8hDw7FTgXQyEpOxlKOnehx9rP88fq2dbk0+C/wYlnTiM6FSYgICUdLBovJTBMUYqhyM3f39nv2ejf4eTa49XYxb2edmY7NyUiIx0jGCIcHCIaJg=='
  },
  {
    id: 'melodic-house', name: 'Melodic House', file: './melodic-house.mp3',
    loopStart: .3, length: 192.05, // the whole song, with its own ending
    volume: .38,
    markAt: 6,
    mark: 'aF1okLvEnWZab5a3tJJtZniRqbCYdGJleZ66r3xOSWaYuayBWFFeeZqihmJVXniUmX1XTmKBmph6XlhjcIKZnINiUVp8payNZltohKGiiW9tfIyan5B5b3OEorWjeWJqgpuqo412bXGAmaWXgG5pd5Ofim5mdIeSkH5rZGlyhZqSeGJaYXiSl4JoXWV3io5/cW9uc4KQh3dubnqKlI5+c3F6ipmVhHd0doWdpZV+bm6AlqCXiH55fIiVjoF+foKKkIyCeHFyf5GWh3hvaXCDkYx8a2RxhZCGd25pbHiHh394cnR8gn53dXV4hI6PgnVubnqKlZOKfnJ0gpGQhX59hpKTiXx6fYKLkpKJgHd1g5OYinZscYeXloh6c21wfYySinxsbHqJiHhqaXmPlYdzaGZpeIuWkXxpYW+EkZGBbmd3kZaIdHF6iYuGfXx+hoeXkXNtmJZdUJ7XqlBOjJ5vbqrHgCpKuNeJPlmapnlxlpZcRX29pl9QiaJyTG+tqGpRcZN8ZYStlExAf76kX05ylJCIjIhjSHGzun9Xa5aMaG2YrI1qaoeLdoKenm1Ye6+tdFZpj5mTj4pzT2SiwpRZU3yYhXaCmIhqZHqOgHyMknFYcJune1Vfip2PgXx3YmSJrZ5vXGyNkYN+hIN1doKPhHqFj35kbpKokWRbe5+bhXJwb3SMo514YWV/kY2GhYJwb4GVkHVtfY2FenuJj3ppcoyUjHxycHWJnJh2XWSDnpaAdnt4c3uNlYd2cHiCiImEf3Z0foyOhHt2d3iCj5KFcWp3jZWKenFyeYiPjYR6cnJ6hY6NhXZudYiTiXtydn+HiYWDenV3gYuLhXx1dHqHjoyAcnF/iYeDhH52dICPj4Bycn6Ii4WBenR5h42DenuEg3l4hI+Jd254iI2Ig3tzdYKPjH5zeISIhYCAfXd6hY+KfXV2gIWDgoWGgXhze4aLioN5dnuEiIR5doCLjYN3c3qBhoqIhHlwdoSMiIB7fH9+foGCf36AgH98f4WDfHd4hIyGdm94ho6Jf3Vxc3yIjYp8dXl+fHt/gYF/goF6cXB5fX18gIOHwdrg4MBeGwYFEkaEqdHk1Lasq62ruaZ3XEMdAgEIFClee5S4x7uurrXC0/X17uzWpndWPjI9W1hRRi4VCAcNFzdhbn2JgHeBl6/E4/b5+e3QtrO6wMXd5NnGoGpDLygnL0hNSUQzGQsKDhQkRVRgYUw5PVNwia7Y6O7mz7m3u8DK4ff7++vKrqqzuLfBxruohFY3LCclK0FPTkYxGQ0NEhYhOkpPSjQhHiUuO1iFpri5qZiaqLW/0+n0+O3Wwbi5wQ=='
  }
];

export const LOBBY_SONG = SONGS[0];

// These play one after the other in matches, unless one song was chosen.
export const PLAYLIST = SONGS.filter(song => song !== LOBBY_SONG);

// Seconds from the beginning of a song to where it starts over.
export const endOf = song => song.loopStart + song.length;

export const songById = id => SONGS.find(song => song.id === id) || SONGS[0];
