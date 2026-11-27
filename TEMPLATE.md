# 개요
프로젝트가 많아짐에 따라 이슈, PR 템플릿및 버저닝 자동화를 지정하는 레포지토리입니다.
# 사용법
## 템플릿 적용법
* 해당 레포지토리에 들어가서 `Use this template` 버튼 클릭
* 레포지토리 정보 입력후 레포지토리 생성
* 커스텀 레이블 적용
* 적용후 프로젝트에서 사용할 깃 브랜치 전략에 맞춰서 브랜치 세팅
* 프로젝트 세팅 진행후 작업 
> 기존 레포지토리에 적용할때는 README.md를 제외한 내용을 복사해서 사용해주세요. 
## 커스텀 레이블 적용
1. labels.json 편집
2. github에서 personal access token 생성
3. `npx github-label-sync --access-token {발급한 personal access token} --labels ./labels.json {레포지토리}` 입력
## 버저닝 자동화 적용
> main 브랜치에 병합하는 시점에 생성하는 PR의 버저닝 레이블을 확인하고, 레포지토리의 태그를 자동으로 버저닝하는 설정

main 브랜치가 base 브랜치인 PR을 생성할때 버저닝에 맞는 레이블을 기입한다.