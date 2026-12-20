# Revisão de segurança — candidata 1.1

- DRB-001: Host/Origin locais, bloqueio de cross-site, bind exclusivamente loopback.
- DRB-002: validação estrutural de projeto em importação e gravação.
- DRB-003: limites de 16 MiB JSON e 2 GiB vídeo, extensão e assinatura de contêiner, arquivo temporário único.
- DRB-004: confinamento de caminhos, rejeição de links simbólicos e rotas estáticas explícitas.
- Dados privados removidos da distribuição; interface original preservada.

## Testes HTTP executados (ambiente Linux)
- interface: 200 (esperado 200)
- JS: 200 (esperado 200)
- host externo: 403 (esperado 403)
- origin externo: 403 (esperado 403)
- sem origin: 403 (esperado 403)
- criar: 201 (esperado 201)
- import inválido: 400 (esperado 400)
- import projeto existente: 201 (esperado 201)
- salvar: 200 (esperado 200)
- conflito: 409 (esperado 409)
- histórico: 200 (esperado 200)
- restaurar: 200 (esperado 200)
- upload html: 400 (esperado 400)
- upload falso: 400 (esperado 400)
- upload assinatura: 201 (esperado 201)
- range: 206 (esperado 206)
- HEAD: 200 (esperado 200)
- travessia: 400 (esperado 400)
- estático privado: 404 (esperado 404)
- symlink: 400 (esperado 400)

O JSON de um projeto existente foi aceito. Não foram testados reprodução real, interface interativa no navegador, Windows ou macOS. O upload de teste usou assinatura sintética, não vídeo decodificável. Não há auditoria independente. Limites são por requisição, não quota total de disco. A validação de estrutura não é um esquema exaustivo de todos os campos opcionais. Acesso pela rede foi desativado deliberadamente.

Os resultados acima pertencem à candidata anterior às alterações de publicação; não constituem reteste integral da versão atual.
