#!/usr/bin/env python3
"""SmarTree · gera o app instalável (PWA) de Ordens e orçamentos de um cliente white label.

Uso:
  python3 tools/gerar_app_cliente.py <subdominio> "<Nome do app>" "<Nome curto>" <#cor> <logo.png|jpg|webp>

Cria:
  apps/<subdominio>.webmanifest
  assets/apps/<subdominio>/icon-192.png, icon-512.png, maskable-512.png, apple-180.png

O ícone é o logo centralizado sobre fundo branco (o "maskable" tem margem maior, para o Android recortar em círculo).
Depois é só publicar: o cliente abre <subdominio>.smartree.com.br no tablet e o Chrome oferece "Instalar app".
"""
import json, os, sys
from PIL import Image

def icone(logo, lado, margem, fundo=(255, 255, 255, 255)):
    tela = Image.new("RGBA", (lado, lado), fundo)
    caixa = int(lado * (1 - 2 * margem))
    l = logo.copy(); l.thumbnail((caixa, caixa), Image.LANCZOS)
    tela.paste(l, ((lado - l.width) // 2, (lado - l.height) // 2), l)
    return tela.convert("RGB")

def main():
    if len(sys.argv) != 6:
        print(__doc__); sys.exit(1)
    sub, nome, curto, cor, arq = sys.argv[1:]
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    logo = Image.open(arq).convert("RGBA")
    pasta = os.path.join(raiz, "assets", "apps", sub); os.makedirs(pasta, exist_ok=True)
    icone(logo, 192, 0.10).save(os.path.join(pasta, "icon-192.png"), optimize=True)
    icone(logo, 512, 0.10).save(os.path.join(pasta, "icon-512.png"), optimize=True)
    icone(logo, 512, 0.20).save(os.path.join(pasta, "maskable-512.png"), optimize=True)
    icone(logo, 180, 0.12).save(os.path.join(pasta, "apple-180.png"), optimize=True)
    mf = {"id": "/?app=servicos", "name": nome, "short_name": curto, "description": f"Ordens de serviço e orçamentos · {nome}",
          "lang": "pt-BR", "start_url": "/?app=servicos", "scope": "/", "display": "standalone", "orientation": "any",
          "background_color": "#FFFFFF", "theme_color": cor,
          "icons": [{"src": f"/assets/apps/{sub}/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                    {"src": f"/assets/apps/{sub}/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                    {"src": f"/assets/apps/{sub}/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}
    with open(os.path.join(raiz, "apps", f"{sub}.webmanifest"), "w", encoding="utf-8") as f:
        json.dump(mf, f, ensure_ascii=False, indent=2)
    print("ok:", sub)

if __name__ == "__main__":
    main()
