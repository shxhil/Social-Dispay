FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

COPY SocialDisplay.sln ./
COPY src/SocialDisplay.Domain/SocialDisplay.Domain.csproj src/SocialDisplay.Domain/
COPY src/SocialDisplay.Application/SocialDisplay.Application.csproj src/SocialDisplay.Application/
COPY src/SocialDisplay.Infrastructure/SocialDisplay.Infrastructure.csproj src/SocialDisplay.Infrastructure/
COPY src/SocialDisplay.Migrations.Sqlite/SocialDisplay.Migrations.Sqlite.csproj src/SocialDisplay.Migrations.Sqlite/
COPY src/SocialDisplay.Migrations.Postgres/SocialDisplay.Migrations.Postgres.csproj src/SocialDisplay.Migrations.Postgres/
COPY src/SocialDisplay.Api/SocialDisplay.Api.csproj src/SocialDisplay.Api/
COPY tests/SocialDisplay.UnitTests/SocialDisplay.UnitTests.csproj tests/SocialDisplay.UnitTests/
COPY tests/SocialDisplay.IntegrationTests/SocialDisplay.IntegrationTests.csproj tests/SocialDisplay.IntegrationTests/

RUN dotnet restore SocialDisplay.sln

COPY . .
RUN dotnet publish src/SocialDisplay.Api/SocialDisplay.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS final
WORKDIR /app
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080

RUN mkdir -p /app/storage
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "SocialDisplay.Api.dll"]
