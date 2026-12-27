// The songs to choose from. Phones load only the chosen one.
//
// To add a song, put its mp3 next to this file and describe it here:
//   id          short name, sent to the other phones and remembered
//   name        shown on the button
//   loopStart   seconds; the song jumps back to here when loopStart + length is over
//   length      seconds, a whole number of bars. The file must go on for about half a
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
    volume: .085,
    markAt: 15.5,
    mark: 'gH2Dg39+f4GFfnuCg3+Af4CBgX6AgX6Cgn5/goF/foGBgH9/gYKAf4CAgoF9f4N/gH99gYJ/gIB/goGAf32Cg36Af36DgICAfoGCfoCAgIF/gICAgX6Ag4B+gIB/goB/goGAfoGBgICBfoGBfoCBgH9+hIB9gYB/gYCAgX+AgX6AgoF/gH+BgH+CgICAf4CAgIJ/f4KAf3+BgYCAgH+Bf3+BgYCAgIB/gIGAf4CBgH+AgYB/gYF+gYCAgIB/f3+BgIGAgICAf4CBf3+BgX+AgICAgX9/gIGAgIB/gICBgH+AgYCAf3+AgH+BgICAgH9/foGAgIGBgYGCgIB/gIB/f4B/gIB/f4B/gIGAgYF/gICBgYGAf35/gHx/hIN/gYWFe3uTh2uAj5BbpW6CbGp5m7+pbktEUHKftreunox/alFESVpwiqCxu7aom4t2Xk0/OkhcbHuOorjFzc3Nv7CQemZRQzUqGxskNElkgZu2ydvf6Ovq5NfMuqOMdl5KNi0gFRYYFR4mM0FWa3iLm7HB0+Hp8Pb49PHn39DCrZ2HcV1MOSkeEg0GBwYNFh8pNkNRYXOAkqe0vsrY4+33+vn/+vXu5NzOwKyhkYBzZ1lRRj0yJyQcFRYXFhcbIigzN0FPXWt9h5SgsLrDztTc4Ons8PDz8e3o5N/UzMK1q6KShXptZVpPSD85Mi8rKyQkIyAiIyQkJywyPEJKU2Jpd4WPm6OyvMLL09re5uvp7+ny6+7p6+Ti29nTycW4saWhkot6dmViVVBAPTIuJyUgHRgZGBkWGh0eISUpLjQ3QkdRW2dxeYOQnqmyvMnP2uLp7vL19fv5+/r48/Lw7urj3dnSzcS9tKqjmpCDfG1nXFRLQTgvLyolICAcHBwdHRobHyQkKS4zOD5ETVJYYWlxeH+Kk5ujrbfAxczV2+Po7O/y9fn4+Pfz8+/r6ODZ083GvbGpo5qPh352bmZdVE1HQjkyLCgnJCAcHRobHR8hIyQoLTE0OUBETlVbZGtze4KJkpegp622u7/IzNHX2eDi5ers7uzv7O7s6ebj4NnU0MW+tqyjmI6Cem9oXlRMRUA4MS0pIyAdHRkaGRwdHCEkJSkrMjU6QURNVFxmcXWDiJCZoKSsr7q6w8XKzdHX2tvi3+fm5ujq5+Xm4+Dd2tXSycW6tq6mm5OLgXluZ2FXUkhEOzYyKygmIx8hHx8jJCQpKS8uMTY2PUFETFRdYWt1fIOMkZmfpKmsr7a5vL/CyMvN0tPY3N7e393i4OLd29nW08zGv7qyq6SckoqCfHNtZV5ZVExIQUA8NjQxMTIxMjI0NTU4OTk8PEBDRw=='
  },
  {
    id: 'afternoon-gambit', name: 'Afternoon Gambit', file: './afternoon-gambit.mp3',
    loopStart: 76.10728, length: 240 * 60 / 165, // 60 bars at 165 beats per minute
    volume: .081,
    markAt: 3.75,
    mark: 'gICAf39+fn5+fX5+fn9/gICCgoKCgoKCg4OEhISEhISDg4ODgoGAgH9+fX19fX5+f3+AgIGBgYKCgoGBgoKDgoKCgYGAgICAf359fXx9fX19fn1+fn5+f39/gIGBgYGBgYGBgYKBgYGBgYCAgIB/f3+AgIB/f4CAgICBgYGBgYKCgoKBgYKCgYGCgYGAgH9/f35+fn5+fn5+fn9/gICAgICBgYKCgoKCgoKCgoKCgYGAgH9/f359fX5+f39/f4CAgICAgIGBgoKCgoOCgoKCgoGBgYCAgIB/gH9/f35+fn19fX19fn5/f39/gICAgIGBgYGBgYGBgYGAgH9/fn5+fn5+fn59fX1+fn5/f4CAgYGCg4ODg4ODg4OCgoGBgYCAgIB/f39/f39/f39/gICAgYGBgYKCgoKCgoOCgoKCgYGBgIB/f39+fn5+fX19fX19fX19fX1+fn9/gIGBgYGBgoKCgoKCgoKBgYGAgH9/f35+f35+fn9/gICBgoKCg4OEhISEhISEg4ODgoGBgYCAf39+fn5+fn5+fn5+f39/f39/gICAgYGBgYGBgICAf39/f35+fX18fHt7e3t7fHx8fX1+fn9/gICBgYGCgoODg4ODg4ODg4KCgoGBgICAgYGBgYCBgH9/fn9/gIGCg4OEg4SEhIODgoKCgYGBgIB/f35+fn59fX5+fX1+f4CAgIKBgYKAgYCAf4B/f3+Af35+fXeDgXmJgn+WjXRPkmyWRnikh6XQwKuMakJCORNSPH6h9P/Zz7ShP0FRUCEnJEu4ete+j+54n8aNhFMiaml7e1xqumWUdYi+e6lfn5V0im6lZk5qSJSEiGmQY2aNf5mhrJGEhJWmsY9pPlNlgIF1bXOEc3aaWXqOaI+dxaydg211XEZLYnx4d6GWtrV/dXdzd4CNgZN9h3JlgVJZZHuEf4qkpYqCg3aHkKOBiXR3eHZ3bG9bgo+NopeZkI+Vf41odGVddG10d5KIg3V3i5qblJGjkJB8b2d3Y2NmcIWNjI+DiX5/kIeTgYF/fX90e29rdmp7fYqQhHt+i4+MioJ+fYaAgXVwcG13eXd5g4mEjIiRlJCJeHh8dnJuenp4d4eEg4SJjY2Lh42HgYJ9d3J0cm1wcXl/iZOPjYyKh4GEhIGBg4B+f3+Cdnp5gHp6fHqAiIyLj4+GgHl4hHtxcndzeoCDgIeMi4aEiIh+ent2d3d0dnJ9gIOEg4iCg4KDgoeCgn16fnd3eXt+gIODhYSHhYSBiISEg4SBgHt6dnZ5f4B/goWFhYeGioKGhoOFgIOBfH94e3p+fn+BhYeHhoCBf317ent6fX18gQ=='
  },
  {
    id: 'deep-house', name: 'Deep House', file: './deep-house.mp3',
    loopStart: .5, length: 128 * 60 / 122, // 32 bars at 122 beats per minute
    volume: .108,
    markAt: 22.5,
    mark: 'jnptaGx0cmp4f4WEiI10d399hHN4e3yGjImBdYF5foN/ioaNloaAeYKGg4B7g4yIkI6CdXl9hYSJiI+NjYyCbXhxenl7hYuRmImGa3d3dn1tdHx4gIiNeniAenp7en+DgYd2bHB4fYF/e4SMio2Lcm94c358goGHhIqRiXeBfXp0e4SLkZiTeXSIj5KVj314bmJudHJrd3uBfoydqqq/oJaTf1AoQF6JkXN0dIaWkqGip5J/bFJdcGpxe5qZjoWMcEQzS3C58/PDqINVIAEWRXCar8C+vqeMj355gnt2W0s1Lk2Aw8+9vq+tmHtvanNiSzkyXXuUqcPV1LehjGMpGSZSd6OtraqbmXBNZXOPkZqNjZN7V09La32RqaOUeGNlgKGUipKVhmZOWG52hX57do6hopejqLCJfFw7JiQ8cqTP1dLGsKNlOUZeb1dgcYOWl46IjpunqK2Qd19FOVBgbnibsLKtjIOMiIZoV1lvhndhfpaokJyUc2BWYnaTn6WlnohwUDtQfIeBipuhpqKJZ3iAjX96bW9qX1d3jIySr7y0mYRzb29TPkRYg52gj6G9tqWYfWNRTUdMaIWVoqqmn4ZgcYyVb3GAhYZ4WVFikJyen5mZi3RlZHZmdo2XioaGeYGKd2BZepamlHyLnpiAbWlYYm5lcYaln6exn411Y2Nuc1NgeZCZk4JxgKijm4iMiHVcREphaYKbp6qlpJKMiG5SSWh4gYuUrMrp5/Tj0sujjXVXUT04HBsNIxkuPmJgfJG5wMPM09/c09K/tqmWeWhMREkxNjA9MDw+Q1RYYHqOrrfFzNPd39LKvqujl4Ryb2dkVFM+Qzs5PzxCQU9ba3iAiZWqucHGyMrIx7ion5mWkIOCenVrZldOQjs5REhOUldgaHB4d4SNmZ2coau4vLa0s7OtqaWWkYp/fH91bWFhYGJaW1dUVVNMR0xZZXF3fIyTmZyXlZCSkZmip6qqrbGupJ2Zl5OHfHx4eHNtZWJqaWtrYmBeXVxbYmBfY2tzdX6Ch4yOhH2Hj5SVmZ2kqKejoJOPjpCRlJeWk5KOiYJ/end0bmdoa25wb2NlcHJubnFrZGJjZGltcXZ/hYOMj4+KiX18f4SGjJGTm6Oko5qTjImGhouUk46OjoeFh4eHh4F4fHx4dnRvbnR4eHh6dm1tb2pnb3Bvc3Z3fn58enRna3B4eYCAhoqNjoyGiHx3e36BjZKQlJaKjJKRjo+Ih4iHhoR/g4aMk5WUkZB+eHlzdXp5en1/gIiJiYZ6a21ubW1zdnx9foF6ent0bXN3d36CeX17d3t/gYSEfX+EhIOAfn6EgoqOkQ=='
  }
];

export const songById = id => SONGS.find(song => song.id === id) || SONGS[0];
