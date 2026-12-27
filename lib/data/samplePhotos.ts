/** 拍照识鸟的示例照片：均为维基共享资源上的实拍照片，已下载到 public/samples，按原许可证署名 */
export interface SamplePhoto {
  id: string;
  src: string;
  author: string;
  license: string;
  source: string;
}

export const SAMPLE_PHOTOS: SamplePhoto[] = [
  {
    "id": "grus-japonensis",
    "src": "/samples/grus-japonensis.jpg",
    "author": "Alastair Rae from London, United Kingdom",
    "license": "CC BY-SA 2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Grus_japonensis_-Hokkaido,_Japan_-several-8_(1).jpg"
  },
  {
    "id": "alcedo-atthis",
    "src": "/samples/alcedo-atthis.jpg",
    "author": "Tony Wood",
    "license": "CC BY 2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Alcedo_atthis_-England-8_(cropped).jpg"
  },
  {
    "id": "haliaeetus-leucocephalus",
    "src": "/samples/haliaeetus-leucocephalus.jpg",
    "author": "Andy Morffew from Itchen Abbas, Hampshire, UK",
    "license": "CC BY 2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Bald_eagle_about_to_fly_in_Alaska_(2016).jpg"
  },
  {
    "id": "ciconia-boyciana",
    "src": "/samples/ciconia-boyciana.jpg",
    "author": "Unknown",
    "license": "CC BY 2.1 jp",
    "source": "https://commons.wikimedia.org/wiki/File:Kounotori_06f4471sv.jpg"
  },
  {
    "id": "pica-pica",
    "src": "/samples/pica-pica.jpg",
    "author": "Alexis Lours",
    "license": "CC BY 4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Eurasian_magpie_2024_03_03_02.jpg"
  },
  {
    "id": "passer-montanus",
    "src": "/samples/passer-montanus.jpg",
    "author": "Laitche",
    "license": "Public domain",
    "source": "https://commons.wikimedia.org/wiki/File:Tree_Sparrow_August_2007_Osaka_Japan.jpg"
  },
  {
    "id": "merops-apiaster",
    "src": "/samples/merops-apiaster.jpg",
    "author": "Andy Morffew from Itchen Abbas, Hampshire, UK",
    "license": "CC BY 2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Bee-eater_(19270331108).jpg"
  },
  {
    "id": "cygnus-cygnus",
    "src": "/samples/cygnus-cygnus.jpg",
    "author": "Andreas Trepte",
    "license": "CC BY-SA 2.5",
    "source": "https://commons.wikimedia.org/wiki/File:Cygnus_cygnus_Singschwan.jpg"
  }
];
