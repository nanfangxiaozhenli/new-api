package controller

import (
	"net/http"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"
)

func GetModelDocumentation(c *gin.Context) {
	content, err := model.GetModelDocumentation()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": "Failed to load documentation"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": gin.H{"content": content}})
}

func UpdateModelDocumentation(c *gin.Context) {
	var request struct {
		Content *string `json:"content"`
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
	if err := common.DecodeJson(c.Request.Body, &request); err != nil ||
		request.Content == nil ||
		len(*request.Content) > 256*1024 || !utf8.ValidString(*request.Content) {
		c.JSON(http.StatusBadRequest, gin.H{"success": false, "message": "Invalid documentation (maximum 256 KiB)"})
		return
	}
	if err := model.SaveModelDocumentation(*request.Content); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"success": false, "message": "Failed to save documentation"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": gin.H{"content": *request.Content}})
}
