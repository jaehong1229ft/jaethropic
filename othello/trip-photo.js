// 세계일주에 쓴 사진의 출처. 순서는 trip-cells.jpg(칸에 넣는 작은 그림 25장)의 순서와 같고, 큰 사진은 trip-이름.jpg입니다.
// 모두 크리에이티브 커먼즈 저작자표시(CC BY) 사진이며, 잘라내고 해 질 녘 색에 맞춰 밝기와 색을 바꿨습니다. 만드는 법은 make_trip.py에 있습니다.
const TRIP_PHOTO = [ // [이름, 칸, 사진 제목, 찍은 사람, CC BY 판, 원본 주소]
  ['ulaanbaatar', '울란바토르', 'Gandan Monastery Ulan Bator', 'yeowatzup', 2, 'https://commons.wikimedia.org/wiki/File:Gandan_Monastery_Ulan_Bator_149198195_d115435a4d_o.jpg'],
  ['tashkent', '타슈켄트', 'Tashkent, Uzbekistan', 'stefan_fotos', 2, 'https://www.flickr.com/photos/31223088@N08/10101473094'],
  ['hanoi', '하노이', 'Lascar Tortoise Tower (Thap Rua) - Hoan Kiem Lake', 'Jorge Láscar', 2, 'https://commons.wikimedia.org/wiki/File:Lascar_Tortoise_Tower_(Thap_Rua)_-_Hoan_Kiem_Lake_(4551035362).jpg'],
  ['bangkok', '방콕', 'Wat Arun at dusk', 'Gaurav Mishra', 2, 'https://www.flickr.com/photos/gauravonomics/11474443466'],
  ['jakarta', '자카르타', 'Monas', 'Farhan Perdana (Blek)', 2, 'https://www.flickr.com/photos/black_claw/5224332017'],
  ['newdelhi', '뉴델리', 'India Gate', 'Bijoy Mohan', 2, 'https://www.flickr.com/photos/bijoymohan/426578345'],
  ['tehran', '테헤란', 'Tehran Skyline', 'Hamed Saber', 2, 'https://commons.wikimedia.org/wiki/File:Tehran_Skyline.jpg'],
  ['cairo', '카이로', 'Giza pyramid complex', 'someone10x', 2, 'https://commons.wikimedia.org/wiki/File:Giza_pyramid_complex_(9200944628).jpg'],
  ['warsaw', '바르샤바', 'Zamek Królewski w Warszawie, widok z Placu Zamkowego', 'McBartosz', 3, 'https://commons.wikimedia.org/wiki/File:Zamek_Kr%C3%B3lewski_w_Warszawie,_widok_z_Placu_Zamkowego.jpg'],
  ['prague', '프라하', '4PM Sunset At Charles Bridge', 'jakeliefer', 2, 'https://www.flickr.com/photos/jakeliefer/331444326'],
  ['budapest', '부다페스트', 'Night scenery in Budapest', 'Sze Lee Lai', 2, 'https://www.flickr.com/photos/szelee/38859284'],
  ['lisbon', '리스본', 'Lisbon at night', 'Konstantinos Dafalias', 2, 'https://www.flickr.com/photos/72906133@N00/4326333554'],
  ['rome', '로마', 'colosseum at dusk', 'Anthony Majanlahti', 2, 'https://www.flickr.com/photos/antmoose/36652919'],
  ['madrid', '마드리드', 'Metropolis - Madrid', 'Pierre-Arnaud KOPP', 2, 'https://www.flickr.com/photos/pa_nda/8261418500'],
  ['berlin', '베를린', 'Brandenburg Gate', 'Clematis Wilt', 2, 'https://www.flickr.com/photos/69294170@N06/15429317856'],
  ['london', '런던', 'London Eye at Dusk/Night', 'Karen Roe', 2, 'https://www.flickr.com/photos/karen_roe/4160022141'],
  ['paris', '파리', 'Eiffel Tower at Sunset', 'Erik Drost', 2, 'https://commons.wikimedia.org/wiki/File:Eiffel_Tower_at_Sunset_(5986779719).jpg'],
  ['beijing', '베이징', 'forbidden city sunset', 'Peter Rowley', 2, 'https://www.flickr.com/photos/haemengine/5542284916'],
  ['tokyo', '도쿄', 'Tokyo Tower at night; May 2016', 'Zengame', 2, 'https://commons.wikimedia.org/wiki/File:Tokyo_Tower_at_night;_May_2016.jpg'],
  ['seoul', '서울', 'Seoul Tower at Sunset', 'Chris Campbell', 2, 'https://www.flickr.com/photos/ccampbell_images/5025335372'],
  ['start', '출발', 'Taken from a window seat on board a BA 747 about to go to London', 'JamesZ_Flickr', 2, 'https://www.flickr.com/photos/jamesz_flickr/435948505'],
  ['island', '무인도', 'Coconut Island at dusk', 'Hitchster', 2, 'https://www.flickr.com/photos/hitchster/3771136708'],
  ['fund', '장학 기금', 'library shelves', 'burnbless', 2, 'https://www.flickr.com/photos/95713517@N06/15678621915'],
  ['flight', '세계여행', 'Seeing Mt. Rainier above the clouds before sunset', 'Sjors Provoost', 2, 'https://www.flickr.com/photos/provoost/12272812243'],
  ['card', '여행 카드', 'Cherry Red Vintage Suitcase', 'The Secret History GRSG', 2, 'https://www.flickr.com/photos/rmdemsick/3196303814'],
];

// 규칙 칸의 '사진과 지도 출처'를 채웁니다. 저작자표시 사진은 제목, 찍은 사람, 사용 허락, 바꾼 점을 보여 주어야 합니다.
{
  const a = (text, href) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });
  document.getElementById('tripsrc')?.append(...TRIP_PHOTO.map(([, name, title, by, v, url]) => { const li = document.createElement('li'); li.append(`${name}: `, a(title, url), `, ${by}, `, a(`CC BY ${v}.0`, `https://creativecommons.org/licenses/by/${v}.0/`)); return li; }));
}
